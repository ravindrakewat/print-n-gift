const mongoose = require('mongoose');
const { Coupon, Cart, Product } = require('../models');
const ApiError = require('../utils/ApiError');

const normalizeCode = (code) => (typeof code === 'string' ? code.trim().toUpperCase() : '');

/**
 * Sum the current DB price of the given items. Client-supplied prices are never trusted;
 * only product IDs and quantities are read from `cartItems`.
 */
const computeSubtotal = async (userId, cartItems) => {
  if (Array.isArray(cartItems) && cartItems.length > 0) {
    const wanted = new Map();
    for (const item of cartItems) {
      const id = String(item?.product?._id || item?.product || item?.productId || '');
      const qty = Number.parseInt(item?.quantity, 10);
      if (!mongoose.Types.ObjectId.isValid(id) || !Number.isInteger(qty) || qty < 1) continue;
      wanted.set(id, (wanted.get(id) || 0) + Math.min(qty, 99));
    }
    if (wanted.size === 0) return 0;
    const products = await Product.find({ _id: { $in: [...wanted.keys()] }, isActive: { $ne: false } })
      .select('sellingPrice')
      .lean();
    return products.reduce((sum, p) => sum + (p.sellingPrice || 0) * wanted.get(String(p._id)), 0);
  }

  const cart = await Cart.findOne({ user: userId }).populate('items.product', 'sellingPrice isActive').lean();
  if (!cart?.items?.length) return 0;
  return cart.items.reduce((sum, item) => {
    if (!item.product || item.product.isActive === false) return sum;
    return sum + (item.product.sellingPrice || 0) * (item.quantity || 1);
  }, 0);
};

const countUserRedemptions = (coupon, userId) =>
  (coupon.usedBy || []).filter((entry) => entry.user && String(entry.user) === String(userId)).length;

const calculateDiscount = (coupon, subtotal) => {
  if (coupon.discountType === 'percentage') {
    const raw = Math.round((subtotal * coupon.discountAmount) / 100);
    const capped = coupon.maxDiscountAmount > 0 ? Math.min(raw, coupon.maxDiscountAmount) : raw;
    return Math.min(capped, subtotal);
  }
  return Math.min(coupon.discountAmount, subtotal);
};

/**
 * Check that a coupon can be applied and compute its discount. Read-only: nothing is redeemed.
 */
const validateCoupon = async (userId, code, cartItems = []) => {
  const cleanCode = normalizeCode(code);
  if (!cleanCode) {
    throw new ApiError(400, 'Coupon code is required.');
  }

  const coupon = await Coupon.findOne({ code: cleanCode, isActive: true }).lean();
  if (!coupon) {
    throw new ApiError(404, 'Invalid or expired coupon code.');
  }
  if (coupon.expiryDate && new Date(coupon.expiryDate) < new Date()) {
    throw new ApiError(400, 'Coupon code has expired.');
  }
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
    throw new ApiError(400, 'Coupon usage limit reached.');
  }
  if (coupon.userUsageLimit > 0 && userId && countUserRedemptions(coupon, userId) >= coupon.userUsageLimit) {
    throw new ApiError(
      400,
      `You have reached the maximum allowed redemptions (${coupon.userUsageLimit}) for coupon ${cleanCode}.`
    );
  }

  const subtotal = await computeSubtotal(userId, cartItems);
  if (subtotal <= 0) {
    throw new ApiError(400, 'Cannot apply coupon to an empty cart.');
  }
  if (coupon.minPurchaseAmount > 0 && subtotal < coupon.minPurchaseAmount) {
    throw new ApiError(400, `Minimum order amount of ₹${coupon.minPurchaseAmount} required for coupon ${cleanCode}.`);
  }

  return {
    code: coupon.code,
    discountType: coupon.discountType,
    discountAmount: calculateDiscount(coupon, subtotal),
    minPurchaseAmount: coupon.minPurchaseAmount,
    message: 'Coupon code applied successfully.',
  };
};

/**
 * Atomically redeem a coupon for one order.
 *
 * A single conditional update checks the global limit, the per-user limit, expiry, and that
 * this order hasn't already redeemed it, so concurrent checkouts can never exceed a limit.
 * Calling it twice for the same order is a no-op that returns true.
 */
const redeemCoupon = async (code, userId, orderId) => {
  const cleanCode = normalizeCode(code);
  if (!cleanCode) return false;

  const userObjectId = new mongoose.Types.ObjectId(String(userId));
  const orderObjectId = new mongoose.Types.ObjectId(String(orderId));

  const res = await Coupon.updateOne(
    {
      code: cleanCode,
      isActive: true,
      expiryDate: { $gt: new Date() },
      'usedBy.orderId': { $ne: orderObjectId },
      $expr: {
        $and: [
          { $or: [{ $lte: ['$usageLimit', 0] }, { $lt: ['$usedCount', '$usageLimit'] }] },
          {
            $or: [
              { $lte: [{ $ifNull: ['$userUsageLimit', 0] }, 0] },
              {
                $lt: [
                  {
                    $size: {
                      $filter: { input: { $ifNull: ['$usedBy', []] }, cond: { $eq: ['$$this.user', userObjectId] } },
                    },
                  },
                  '$userUsageLimit',
                ],
              },
            ],
          },
        ],
      },
    },
    {
      $inc: { usedCount: 1 },
      $push: { usedBy: { user: userObjectId, orderId: orderObjectId, usedAt: new Date() } },
    }
  );

  if (res.modifiedCount === 1) return true;

  // Already redeemed by this very order? Treat as success (idempotent).
  const already = await Coupon.exists({ code: cleanCode, 'usedBy.orderId': orderObjectId });
  if (already) return true;

  throw new ApiError(400, `Coupon ${cleanCode} can no longer be applied (expired or usage limit reached).`);
};

/**
 * Undo a redemption made by `orderId`. Only touches the counter if that order really
 * redeemed the coupon, so cancelling an order that never redeemed it is harmless.
 */
const releaseCoupon = async (code, orderId) => {
  const cleanCode = normalizeCode(code);
  if (!cleanCode || !orderId) return false;
  const orderObjectId = new mongoose.Types.ObjectId(String(orderId));

  const res = await Coupon.updateOne(
    { code: cleanCode, 'usedBy.orderId': orderObjectId },
    { $inc: { usedCount: -1 }, $pull: { usedBy: { orderId: orderObjectId } } }
  );
  return res.modifiedCount === 1;
};

module.exports = {
  validateCoupon,
  redeemCoupon,
  releaseCoupon,
  calculateDiscount,
};
