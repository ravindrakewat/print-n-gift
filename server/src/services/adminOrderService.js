const { Order, Payment } = require('../models');
const ApiError = require('../utils/ApiError');
const { createNotification } = require('./notificationService');
const lifecycle = require('./orderLifecycle');

/**
 * Status transitions an admin may make. Cancellation always goes through
 * orderLifecycle.cancelOrder so stock, coupons and refunds are handled.
 */
const ADMIN_TRANSITIONS = {
  PAYMENT_PENDING: ['CANCELLED'],
  PLACED: ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'PACKED', 'SHIPPED', 'CANCELLED'],
  PROCESSING: ['PACKED', 'SHIPPED', 'CANCELLED'],
  PACKED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  OUT_OF_STOCK_PENDING_REFUND: ['CANCELLED'],
};

const STATUS_NOTIFICATIONS = {
  CONFIRMED: { title: 'Order Confirmed', verb: 'has been confirmed.', type: 'ORDER_CONFIRMED' },
  PROCESSING: { title: 'Order Processing', verb: 'is being prepared.', type: 'ORDER_PROCESSING' },
  PACKED: { title: 'Order Packed', verb: 'has been packed.', type: 'ORDER_PACKED' },
  SHIPPED: { title: 'Order Shipped', verb: 'has been shipped!', type: 'ORDER_SHIPPED' },
  DELIVERED: { title: 'Order Delivered', verb: 'has been delivered. Thank you!', type: 'ORDER_DELIVERED' },
};

/** An order may move into fulfilment only if it is COD or its online payment is captured. */
const assertFulfillable = (order) => {
  if (order.paymentMethod === 'ONLINE' && order.paymentStatus !== 'PAID') {
    throw new ApiError(400, 'This online order has not been paid. Only paid orders can be fulfilled.');
  }
};

const markCodPaid = async (order) => {
  await Order.updateOne({ _id: order._id, paymentMethod: 'COD' }, { $set: { paymentStatus: 'PAID' } });
  await Payment.updateOne(
    { order: order._id, provider: 'COD', status: { $ne: 'PAID' } },
    { $set: { status: 'PAID', paidAt: new Date() } }
  );
};

/**
 * Move an order to a new fulfilment status (not cancellation). Conditional on the status
 * not having changed since it was read, so two admins can't race each other.
 */
const transitionOrder = async (order, nextStatus, { notify = true } = {}) => {
  const allowed = ADMIN_TRANSITIONS[order.orderStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new ApiError(400, `Cannot change order status from ${order.orderStatus} to ${nextStatus}.`);
  }
  assertFulfillable(order);

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, orderStatus: order.orderStatus },
    { $set: { orderStatus: nextStatus } },
    { new: true }
  );
  if (!updated) {
    throw new ApiError(409, 'The order was updated by someone else. Refresh and try again.');
  }

  if (nextStatus === 'DELIVERED' && updated.paymentMethod === 'COD') {
    await markCodPaid(updated);
  }

  const n = STATUS_NOTIFICATIONS[nextStatus];
  if (notify && n) {
    await createNotification({
      user: updated.user,
      title: n.title,
      message: `Your order #${updated.orderNumber} ${n.verb}`,
      type: n.type,
      order: updated._id,
      orderNumber: updated.orderNumber,
      referenceId: `${nextStatus}_${updated.orderNumber}`,
    });
  }
  return Order.findById(updated._id);
};

/**
 * Manual payment-status changes an admin may make:
 *  - COD: PENDING → PAID (cash collected)
 *  - any: REFUND_PENDING → REFUNDED (after the refund was issued in the Razorpay dashboard)
 * Online orders can never be marked PAID manually.
 */
const updatePaymentStatus = async (order, paymentStatus) => {
  if (paymentStatus === order.paymentStatus) return order;

  if (paymentStatus === 'PAID') {
    if (order.paymentMethod !== 'COD') {
      throw new ApiError(400, 'Online payments cannot be manually marked as paid. Must be verified through payment gateway.');
    }
    if (order.orderStatus === 'CANCELLED') throw new ApiError(400, 'Cannot mark a cancelled order as paid.');
    await markCodPaid(order);
    return Order.findById(order._id);
  }

  if (paymentStatus === 'REFUNDED') {
    if (order.paymentStatus !== 'REFUND_PENDING') {
      throw new ApiError(400, 'Only orders with a pending refund can be marked as refunded.');
    }
    await Order.updateOne({ _id: order._id, paymentStatus: 'REFUND_PENDING' }, { $set: { paymentStatus: 'REFUNDED' } });
    await Payment.updateOne(
      { order: order._id, status: { $in: ['REFUND_PENDING', 'PAID'] } },
      { $set: { status: 'REFUNDED', refundStatus: 'PROCESSED', refundedAt: new Date() } }
    );
    await createNotification({
      user: order.user,
      title: 'Refund Processed',
      message: `Your refund of ₹${order.grandTotal} for order #${order.orderNumber} has been processed.`,
      type: 'PAYMENT_SUCCESS',
      order: order._id,
      orderNumber: order.orderNumber,
      referenceId: `REFUNDED_${order.orderNumber}`,
    });
    return Order.findById(order._id);
  }

  throw new ApiError(400, `Payment status cannot be manually changed to ${paymentStatus}.`);
};

/**
 * Admin endpoint entry point: apply an orderStatus and/or paymentStatus change.
 */
const adminUpdateOrder = async (orderNumber, { orderStatus, paymentStatus, reason } = {}) => {
  if (typeof orderNumber !== 'string') throw new ApiError(404, 'Order not found');
  if (orderStatus !== undefined && !Object.prototype.hasOwnProperty.call(ADMIN_TRANSITIONS, orderStatus)) {
    throw new ApiError(400, `Invalid orderStatus: ${orderStatus}`);
  }
  if (paymentStatus !== undefined && typeof paymentStatus !== 'string') {
    throw new ApiError(400, 'Invalid paymentStatus');
  }
  if (!orderStatus && !paymentStatus) throw new ApiError(400, 'Nothing to update.');

  let order = await Order.findOne({ orderNumber: orderNumber.toUpperCase() });
  if (!order) throw new ApiError(404, 'Order not found');

  if (orderStatus && orderStatus !== order.orderStatus) {
    if (orderStatus === 'CANCELLED') {
      order = await lifecycle.cancelOrder(
        { _id: order._id },
        {
          reason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : 'Cancelled by store',
          by: 'ADMIN',
          allowedStatuses: lifecycle.ADMIN_CANCELLABLE,
        }
      );
    } else {
      order = await transitionOrder(order, orderStatus);
    }
  }

  if (paymentStatus) {
    order = await updatePaymentStatus(order, paymentStatus);
  }
  return order;
};

module.exports = {
  ADMIN_TRANSITIONS,
  assertFulfillable,
  transitionOrder,
  markCodPaid,
  adminUpdateOrder,
};
