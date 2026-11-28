const { Order, Cart, Address, Payment } = require('../models');
const ApiError = require('../utils/ApiError');
const { calculateShipping, calculateShippingDetails, validatePincode } = require('./shippingService');
const { calculateTax } = require('./taxService');
const { generateOrderNumber } = require('../utils/orderNumberGenerator');
const { validateCoupon, redeemCoupon, releaseCoupon } = require('./couponService');
const { createNotification } = require('./notificationService');
const lifecycle = require('./orderLifecycle');

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

/**
 * Validate an optional client-supplied idempotency key. Returns '' when absent.
 */
const normalizeIdempotencyKey = (key) => {
  if (key === undefined || key === null || key === '') return '';
  if (typeof key !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new ApiError(400, 'Invalid idempotency key.');
  }
  return key;
};

/**
 * Validates cart and address, calculates complete checkout summary dynamically from DB Product prices.
 */
const validateAndCalculateCheckout = async (userId, addressId, options = {}) => {
  const cart = await Cart.findOne({ user: userId }).populate({
    path: 'items.product',
    select: 'name slug sku thumbnail sellingPrice mrp stockQuantity trackInventory isActive hsnCode gstRate taxInclusive',
  });

  if (!cart || !cart.items || cart.items.length === 0) {
    throw new ApiError(400, 'Checkout failed: Your cart is empty.');
  }

  const validAddress = await Address.findOne({ _id: addressId, user: userId }).lean();
  if (!validAddress) {
    throw new ApiError(400, 'Invalid shipping address. Please select a valid address from your account.');
  }

  if (!validatePincode(validAddress.pincode)) {
    throw new ApiError(400, 'Invalid shipping destination pincode. Must be a valid 6-digit Indian pincode.');
  }

  let subtotal = 0;
  const itemsSnapshot = [];

  for (const item of cart.items) {
    const prod = item.product;
    if (!prod || prod.isActive === false) {
      throw new ApiError(400, 'One or more items in your cart are no longer available.');
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new ApiError(400, `Invalid quantity for "${prod.name}". Please update your cart.`);
    }
    if (prod.stockQuantity < item.quantity) {
      throw new ApiError(
        400,
        `Insufficient stock for "${prod.name}". Available: ${prod.stockQuantity}, Requested: ${item.quantity}`
      );
    }

    const sellingPrice = prod.sellingPrice;
    const mrp = prod.mrp || sellingPrice;
    const itemSubtotal = sellingPrice * item.quantity;
    subtotal += itemSubtotal;

    itemsSnapshot.push({
      product: prod._id,
      name: prod.name,
      sku: prod.sku || '',
      thumbnail: prod.thumbnail || '',
      quantity: item.quantity,
      mrp,
      sellingPrice,
      discount: Math.max(0, mrp - sellingPrice),
      subtotal: itemSubtotal,
      hsnCode: prod.hsnCode || '',
      gstRate: prod.gstRate !== undefined ? prod.gstRate : 0,
      taxInclusive: prod.taxInclusive !== false,
      couponCode: '',
    });
  }

  let discount = 0;
  let appliedCouponCode = '';
  const couponParam = typeof options === 'object' ? options.couponCode : '';
  if (couponParam) {
    const couponRes = await validateCoupon(userId, couponParam, itemsSnapshot);
    discount = couponRes.discountAmount || 0;
    appliedCouponCode = couponRes.code;
    itemsSnapshot.forEach((it) => {
      it.couponCode = appliedCouponCode;
    });
  }

  const paymentMethod = typeof options === 'string' ? options : options?.paymentMethod || 'ONLINE';
  const netSubtotal = Math.max(0, subtotal - discount);

  const shippingDetails = await calculateShippingDetails({
    subtotal: netSubtotal,
    address: validAddress,
    paymentMethod,
  });

  if (!shippingDetails.serviceable) {
    throw new ApiError(400, shippingDetails.message || 'Destination pincode is not serviceable for delivery.');
  }

  if (paymentMethod === 'COD' && shippingDetails.codAvailable === false) {
    throw new ApiError(400, 'Cash on Delivery (COD) is not available for this delivery destination.');
  }

  const shippingCharge =
    shippingDetails.shippingCharge !== undefined ? shippingDetails.shippingCharge : calculateShipping(netSubtotal, validAddress);
  const tax = calculateTax(netSubtotal);
  const grandTotal = netSubtotal + shippingCharge + tax;

  return {
    cart,
    addressSnapshot: {
      fullName: validAddress.fullName,
      phone: validAddress.phone,
      addressLine1: validAddress.addressLine1,
      addressLine2: validAddress.addressLine2 || '',
      area: validAddress.area || '',
      city: validAddress.city,
      state: validAddress.state,
      pincode: validAddress.pincode,
      landmark: validAddress.landmark || '',
      country: validAddress.country || 'India',
    },
    itemsSnapshot,
    subtotal,
    discount,
    appliedCouponCode,
    shippingCharge,
    tax,
    grandTotal,
    shippingDetails,
  };
};

/**
 * Preview checkout summary without creating order or deducting inventory
 */
const previewCheckout = async (userId, addressId, couponCode = '') => {
  const calc = await validateAndCalculateCheckout(userId, addressId, { couponCode });
  return {
    items: calc.itemsSnapshot,
    shippingAddress: calc.addressSnapshot,
    subtotal: calc.subtotal,
    discount: calc.discount,
    shippingCharge: calc.shippingCharge,
    tax: calc.tax,
    grandTotal: calc.grandTotal,
    serviceable: calc.shippingDetails?.serviceable ?? true,
    freeShippingApplied: calc.shippingDetails?.freeShippingApplied ?? false,
    estimatedDispatchDays: calc.shippingDetails?.estimatedDispatchDays ?? 1,
    estimatedDeliveryDays: calc.shippingDetails?.estimatedDeliveryDays ?? 4,
    zoneName: calc.shippingDetails?.zoneName ?? 'Standard',
    codAvailable: calc.shippingDetails?.codAvailable ?? true,
    message: calc.shippingDetails?.message ?? '',
  };
};

/**
 * Persist a new order in PAYMENT_PENDING state and reserve its coupon.
 *
 * Returns { order, existing } where `existing` is true when an order with the same
 * (user, idempotencyKey) was already created, in which case nothing new happens.
 */
const createPendingOrder = async (userId, { addressId, paymentMethod, couponCode = '', idempotencyKey = '' }) => {
  const key = normalizeIdempotencyKey(idempotencyKey);
  if (key) {
    const existing = await Order.findOne({ user: userId, idempotencyKey: key });
    if (existing) return { order: existing, existing: true };
  }

  const calc = await validateAndCalculateCheckout(userId, addressId, { paymentMethod, couponCode });

  let order;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      order = await Order.create({
        orderNumber: generateOrderNumber(),
        user: userId,
        items: calc.itemsSnapshot,
        shippingAddress: calc.addressSnapshot,
        billingAddress: calc.addressSnapshot,
        subtotal: calc.subtotal,
        discount: calc.discount,
        shippingCharge: calc.shippingCharge,
        tax: calc.tax,
        grandTotal: calc.grandTotal,
        paymentMethod,
        paymentStatus: 'PENDING',
        orderStatus: 'PAYMENT_PENDING',
        idempotencyKey: key,
        couponCode: calc.appliedCouponCode,
        inventoryDeducted: false,
      });
      break;
    } catch (err) {
      if (err.code !== 11000) throw err;
      // Same idempotency key raced in from a parallel request: return that order.
      if (key && err.keyPattern?.idempotencyKey) {
        const existing = await Order.findOne({ user: userId, idempotencyKey: key });
        if (existing) return { order: existing, existing: true };
      }
      // Otherwise an order-number collision: retry with a new number.
      if (attempt === 2) throw err;
    }
  }

  if (calc.appliedCouponCode) {
    try {
      await redeemCoupon(calc.appliedCouponCode, userId, order._id);
    } catch (err) {
      await Order.deleteOne({ _id: order._id });
      throw err;
    }
  }

  return { order, existing: false, calc };
};

/**
 * Create an order. COD orders are placed immediately (stock deducted); ONLINE orders are
 * created as PAYMENT_PENDING and confirmed by the payment flow.
 */
const createOrder = async (userId, { addressId, paymentMethod = 'COD', couponCode = '', idempotencyKey = '' }) => {
  const method = paymentMethod === 'ONLINE' ? 'ONLINE' : 'COD';
  const { order, existing } = await createPendingOrder(userId, { addressId, paymentMethod: method, couponCode, idempotencyKey });
  if (existing || method === 'ONLINE') return order;

  // COD: deduct stock, then flip PAYMENT_PENDING → PLACED. If anything fails, undo everything.
  const stock = await lifecycle.deductInventory(order.items);
  if (!stock.ok) {
    if (order.couponCode) await releaseCoupon(order.couponCode, order._id);
    await Order.deleteOne({ _id: order._id });
    throw new ApiError(
      409,
      `Product "${stock.failedItem.name}" is no longer available in the requested quantity. Please update your cart.`
    );
  }

  const placed = await Order.findOneAndUpdate(
    { _id: order._id, orderStatus: 'PAYMENT_PENDING' },
    { $set: { orderStatus: 'PLACED', placedAt: new Date(), inventoryDeducted: true } },
    { new: true }
  );
  if (!placed) {
    // Cancelled in the instant between creation and placement: give the stock back.
    await lifecycle.incrementInventory(order.items);
    throw new ApiError(409, 'Order could not be placed. Please try again.');
  }

  await Payment.create({
    user: userId,
    order: placed._id,
    provider: 'COD',
    providerOrderId: `COD_${placed.orderNumber}`,
    amount: placed.grandTotal,
    status: 'PENDING',
    method: 'COD',
  });

  await Cart.updateOne({ user: userId }, { $set: { items: [] } });

  await createNotification({
    user: userId,
    title: 'Order Placed',
    message: `Your order #${placed.orderNumber} has been placed. Pay ₹${placed.grandTotal} on delivery.`,
    type: 'ORDER_PLACED',
    order: placed._id,
    orderNumber: placed.orderNumber,
    referenceId: `ORDER_PLACED_${placed.orderNumber}`,
  });

  return placed;
};

/**
 * Get User Order History
 */
const getUserOrders = async (userId, page = 1, limit = 10) => {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
  const skip = (p - 1) * l;

  const filter = { user: userId };
  const [orders, total] = await Promise.all([
    Order.find(filter).select('-idempotencyKey').sort({ createdAt: -1 }).skip(skip).limit(l).lean(),
    Order.countDocuments(filter),
  ]);

  return {
    orders,
    pagination: {
      total,
      page: p,
      limit: l,
      pages: Math.ceil(total / l),
    },
  };
};

/**
 * Get Order Details with Strict IDOR check
 */
const getOrderByNumber = async (userId, orderNumber) => {
  if (typeof orderNumber !== 'string') throw new ApiError(404, 'Order not found.');
  const order = await Order.findOne({ orderNumber: orderNumber.toUpperCase(), user: userId }).select('-idempotencyKey').lean();
  if (!order) {
    throw new ApiError(404, 'Order not found.');
  }
  return order;
};

/**
 * Customer cancellation. Atomic and idempotent; see orderLifecycle.cancelOrder.
 */
const cancelOrder = async (userId, orderNumber, reason = '') => {
  if (typeof orderNumber !== 'string') throw new ApiError(404, 'Order not found.');
  const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 500) : '';
  return lifecycle.cancelOrder(
    { orderNumber: orderNumber.toUpperCase(), user: userId },
    { reason: cleanReason || 'Cancelled by customer', by: 'CUSTOMER' }
  );
};

module.exports = {
  previewCheckout,
  createOrder,
  createPendingOrder,
  getUserOrders,
  getOrderByNumber,
  cancelOrder,
  validateAndCalculateCheckout,
  normalizeIdempotencyKey,
};
