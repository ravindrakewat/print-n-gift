/**
 * Order lifecycle: the single place where stock, coupons, payment confirmation and
 * cancellation change state.
 *
 * Every transition is claimed with one conditional (atomic) database update before any side
 * effect runs. If two requests race (payment verify + webhook, double-click cancel, customer
 * cancel during payment), exactly one wins the claim and the other becomes a no-op. This
 * works on any MongoDB deployment; no multi-document transactions are required.
 */
const { Order, Payment, Product, Cart, Shipment, User } = require('../models');
const ApiError = require('../utils/ApiError');
const { releaseCoupon } = require('./couponService');
const { createNotification } = require('./notificationService');

const CUSTOMER_CANCELLABLE = ['PAYMENT_PENDING', 'PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED'];
const ADMIN_CANCELLABLE = [...CUSTOMER_CANCELLABLE, 'OUT_OF_STOCK_PENDING_REFUND'];

/**
 * Was stock deducted for this order? New orders record it explicitly; for orders created
 * before the field existed it is inferred from status, matching the old code's behaviour.
 */
const wasInventoryDeducted = (order) => {
  if (order.inventoryRestored) return false;
  if (typeof order.inventoryDeducted === 'boolean') return order.inventoryDeducted;
  if (order.orderStatus === 'PAYMENT_PENDING' || order.orderStatus === 'OUT_OF_STOCK_PENDING_REFUND') return false;
  if (order.paymentMethod === 'COD') return true;
  return ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED'].includes(order.orderStatus);
};

const orderCouponCode = (order) => order.couponCode || order.items?.find((i) => i.couponCode)?.couponCode || '';

/**
 * Deduct stock for every item. Each decrement is conditional on enough stock remaining;
 * on the first failure every decrement made so far is undone.
 * Returns { ok: true } or { ok: false, failedItem }.
 */
const deductInventory = async (items) => {
  const done = [];
  for (const item of items) {
    const res = await Product.updateOne(
      { _id: item.product, stockQuantity: { $gte: item.quantity } },
      { $inc: { stockQuantity: -item.quantity } }
    );
    if (res.modifiedCount === 0) {
      await incrementInventory(done);
      return { ok: false, failedItem: item };
    }
    done.push(item);
  }
  return { ok: true };
};

const incrementInventory = async (items) => {
  for (const item of items) {
    await Product.updateOne({ _id: item.product }, { $inc: { stockQuantity: item.quantity } });
  }
};

/**
 * Put stock back for an order, at most once per order no matter how many callers race.
 */
const restoreInventoryOnce = async (order) => {
  if (!wasInventoryDeducted(order)) return false;
  const claim = await Order.updateOne(
    { _id: order._id, inventoryRestored: { $ne: true } },
    { $set: { inventoryRestored: true, inventoryDeducted: false } }
  );
  if (claim.modifiedCount !== 1) return false;
  await incrementInventory(order.items || []);
  return true;
};

const notifyAdmins = async ({ title, message, order, referenceId }) => {
  const admins = await User.find({ role: 'admin' }).select('_id').lean();
  for (const admin of admins) {
    await createNotification({
      user: admin._id,
      title,
      message,
      type: 'PAYMENT_FAILED',
      order: order._id,
      orderNumber: order.orderNumber,
      referenceId: `${referenceId}_${admin._id}`,
    });
  }
};

/**
 * Flag a captured payment for refund (payment arrived for an order we can't fulfil).
 */
const flagRefund = async (order, payment, reason) => {
  await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: 'REFUND_PENDING' } });
  if (payment) {
    await Payment.updateOne(
      { _id: payment._id },
      {
        $set: {
          status: 'REFUND_PENDING',
          refundStatus: 'PENDING',
          refundAmount: payment.amount ?? order.grandTotal,
          refundReason: reason,
        },
      }
    );
  }
  await notifyAdmins({
    title: 'Action Required: Refund Pending',
    message: `Order #${order.orderNumber} (₹${order.grandTotal}): ${reason}`,
    order,
    referenceId: `ADMIN_REFUND_REQ_${order.orderNumber}`,
  });
};

/**
 * Cancel an order atomically and run every side effect exactly once:
 * stock restored (if it was deducted), coupon released, refund flagged if paid,
 * shipment cancelled, customer notified.
 *
 * @param {object} filter  identifies the order, e.g. { orderNumber, user } for customers
 * @param {object} opts    { reason, by: 'CUSTOMER'|'ADMIN'|'SYSTEM', allowedStatuses }
 */
const cancelOrder = async (filter, { reason = '', by = 'CUSTOMER', allowedStatuses = CUSTOMER_CANCELLABLE } = {}) => {
  const now = new Date();
  const previous = await Order.findOneAndUpdate(
    { ...filter, orderStatus: { $in: allowedStatuses } },
    { $set: { orderStatus: 'CANCELLED', cancelledAt: now, cancelReason: reason || 'Cancelled', cancelledBy: by } },
    { new: false }
  );

  if (!previous) {
    const existing = await Order.findOne(filter).select('orderStatus').lean();
    if (!existing) throw new ApiError(404, 'Order not found.');
    if (existing.orderStatus === 'CANCELLED') throw new ApiError(400, 'Order is already cancelled.');
    throw new ApiError(
      400,
      `Order cannot be cancelled in its current state (${existing.orderStatus}). Shipped or delivered orders cannot be cancelled.`
    );
  }

  await restoreInventoryOnce(previous);

  const coupon = orderCouponCode(previous);
  if (coupon) await releaseCoupon(coupon, previous._id);

  await Shipment.updateOne({ order: previous._id }, { $set: { shipmentStatus: 'CANCELLED' } });

  const wasPaid = previous.paymentStatus === 'PAID' || previous.paymentStatus === 'REFUND_PENDING';
  if (previous.paymentMethod === 'ONLINE' && wasPaid) {
    const payment = await Payment.findOne({ order: previous._id, status: { $in: ['PAID', 'REFUND_PENDING'] } });
    if (previous.paymentStatus === 'PAID') {
      await flagRefund(previous, payment, `Order cancelled (${by.toLowerCase()}): ${reason || 'no reason given'}`);
    }
    await createNotification({
      user: previous.user,
      title: 'Order Cancelled — Refund Pending',
      message: `Your order #${previous.orderNumber} has been cancelled. A refund of ₹${previous.grandTotal} is being processed.`,
      type: 'ORDER_CANCELLED',
      order: previous._id,
      orderNumber: previous.orderNumber,
      referenceId: `ORDER_CANCELLED_${previous.orderNumber}`,
    });
  } else {
    if (previous.paymentMethod === 'COD') {
      await Payment.updateOne({ order: previous._id, status: 'PENDING' }, { $set: { status: 'FAILED', failureReason: 'Order cancelled' } });
    }
    await createNotification({
      user: previous.user,
      title: 'Order Cancelled',
      message: `Your order #${previous.orderNumber} has been cancelled.`,
      type: 'ORDER_CANCELLED',
      order: previous._id,
      orderNumber: previous.orderNumber,
      referenceId: `ORDER_CANCELLED_${previous.orderNumber}`,
    });
  }

  return Order.findById(previous._id);
};

/**
 * Confirm a successfully captured online payment. Safe to call from both the client verify
 * endpoint and the webhook, concurrently and repeatedly.
 *
 * @returns {{ order, outcome }} outcome: 'CONFIRMED' | 'ALREADY_PROCESSED' | 'REFUND_PENDING'
 */
const confirmOnlinePayment = async ({ order, payment, providerPaymentId, signature = '', source }) => {
  // 1. Claim the payment. Only one caller can move it out of PENDING/FAILED.
  const claimed = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ['PENDING', 'FAILED'] } },
    {
      $set: {
        status: 'PAID',
        providerPaymentId: providerPaymentId || payment.providerPaymentId || '',
        providerSignature: signature || payment.providerSignature || '',
        signatureVerified: true,
        paidAt: new Date(),
        failureReason: '',
        'metadata.confirmedVia': source,
      },
    },
    { new: true }
  );

  if (!claimed) {
    return { order: await Order.findById(order._id), outcome: 'ALREADY_PROCESSED' };
  }

  // 2. Money is captured. If the order was cancelled meanwhile, refund instead of confirming.
  const current = await Order.findById(order._id);
  if (current.orderStatus !== 'PAYMENT_PENDING') {
    await flagRefund(current, claimed, `Payment received after the order was ${current.orderStatus.toLowerCase()}.`);
    await createNotification({
      user: current.user,
      title: 'Payment Received — Refund Pending',
      message: `We received your payment for order #${current.orderNumber}, but the order was already ${current.orderStatus.toLowerCase()}. A full refund is being processed.`,
      type: 'PAYMENT_FAILED',
      order: current._id,
      orderNumber: current.orderNumber,
      referenceId: `LATE_PAYMENT_REFUND_${current.orderNumber}`,
    });
    return { order: await Order.findById(order._id), outcome: 'REFUND_PENDING' };
  }

  // 3. Deduct stock.
  const stock = await deductInventory(current.items);
  if (!stock.ok) {
    const moved = await Order.updateOne(
      { _id: current._id, orderStatus: 'PAYMENT_PENDING' },
      {
        $set: {
          orderStatus: 'OUT_OF_STOCK_PENDING_REFUND',
          cancelReason: `Product "${stock.failedItem.name}" ran out of stock before payment confirmation.`,
          inventoryDeducted: false,
        },
      }
    );
    const coupon = orderCouponCode(current);
    if (moved.modifiedCount === 1 && coupon) await releaseCoupon(coupon, current._id);
    await flagRefund(current, claimed, `Stock depleted for ${stock.failedItem.name}.`);
    await createNotification({
      user: current.user,
      title: 'Order Out of Stock — Refund Pending',
      message: `Your payment was received, but "${stock.failedItem.name}" ran out of stock. A refund of ₹${current.grandTotal} is being processed.`,
      type: 'PAYMENT_FAILED',
      order: current._id,
      orderNumber: current.orderNumber,
      referenceId: `OOS_REFUND_${current.orderNumber}`,
    });
    return { order: await Order.findById(order._id), outcome: 'REFUND_PENDING' };
  }

  // 4. Confirm, but only if nobody cancelled the order while we were deducting stock.
  const confirmed = await Order.findOneAndUpdate(
    { _id: current._id, orderStatus: 'PAYMENT_PENDING' },
    { $set: { orderStatus: 'CONFIRMED', paymentStatus: 'PAID', placedAt: new Date(), inventoryDeducted: true } },
    { new: true }
  );

  if (!confirmed) {
    await incrementInventory(current.items);
    const latest = await Order.findById(current._id);
    await flagRefund(latest, claimed, 'Payment received while the order was being cancelled.');
    return { order: await Order.findById(order._id), outcome: 'REFUND_PENDING' };
  }

  await Cart.updateOne({ user: confirmed.user }, { $set: { items: [] } });

  await createNotification({
    user: confirmed.user,
    title: 'Payment Received',
    message: `Payment received for order #${confirmed.orderNumber}.`,
    type: 'PAYMENT_SUCCESS',
    order: confirmed._id,
    orderNumber: confirmed.orderNumber,
    referenceId: `PAYMENT_SUCCESS_${confirmed.orderNumber}`,
  });
  await createNotification({
    user: confirmed.user,
    title: 'Order Confirmed',
    message: `Your order #${confirmed.orderNumber} has been confirmed.`,
    type: 'ORDER_CONFIRMED',
    order: confirmed._id,
    orderNumber: confirmed.orderNumber,
    referenceId: `ORDER_CONFIRMED_${confirmed.orderNumber}`,
  });

  return { order: confirmed, outcome: 'CONFIRMED' };
};

/**
 * Record a failed payment attempt without blocking a retry. The order stays
 * PAYMENT_PENDING so the customer can pay again with the same Razorpay order.
 */
const recordPaymentFailure = async ({ order, payment, reason, providerPaymentId = '' }) => {
  await Payment.updateOne(
    { _id: payment._id, status: 'PENDING' },
    { $set: { status: 'FAILED', failureReason: reason, ...(providerPaymentId ? { providerPaymentId } : {}) } }
  );
  await Order.updateOne({ _id: order._id, orderStatus: 'PAYMENT_PENDING', paymentStatus: 'PENDING' }, { $set: { paymentStatus: 'FAILED' } });
};

/**
 * Cancel online orders left unpaid for longer than `maxAgeMinutes`, releasing their coupon
 * reservations. A payment that still arrives later is refunded by confirmOnlinePayment.
 */
const expireStalePendingOrders = async (maxAgeMinutes = Number(process.env.PENDING_ORDER_EXPIRY_MINUTES) || 60) => {
  const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000);
  const stale = await Order.find({ orderStatus: 'PAYMENT_PENDING', createdAt: { $lt: cutoff } })
    .select('_id')
    .limit(200)
    .lean();

  let expired = 0;
  for (const { _id } of stale) {
    try {
      await cancelOrder({ _id }, { reason: 'Payment was not completed in time.', by: 'SYSTEM', allowedStatuses: ['PAYMENT_PENDING'] });
      await Payment.updateOne({ order: _id, status: { $in: ['PENDING', 'FAILED'] } }, { $set: { status: 'FAILED', failureReason: 'Expired unpaid' } });
      expired += 1;
    } catch (err) {
      if (!(err instanceof ApiError)) console.error('[Order Expiry]', err.message);
    }
  }
  return expired;
};

module.exports = {
  CUSTOMER_CANCELLABLE,
  ADMIN_CANCELLABLE,
  wasInventoryDeducted,
  orderCouponCode,
  deductInventory,
  incrementInventory,
  restoreInventoryOnce,
  cancelOrder,
  confirmOnlinePayment,
  recordPaymentFailure,
  expireStalePendingOrders,
  flagRefund,
};
