const crypto = require('crypto');
const { Order, Payment, WebhookEvent } = require('../models');
const ApiError = require('../utils/ApiError');
const { createPendingOrder } = require('./orderService');
const lifecycle = require('./orderLifecycle');

const isProduction = () => process.env.NODE_ENV === 'production';
const hasRazorpayCredentials = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

/**
 * Mock payments exist only for local development without Razorpay keys. They are never
 * accepted in production or whenever real credentials are configured.
 */
const mockPaymentsAllowed = () => !isProduction() && !hasRazorpayCredentials();

/** Constant-time comparison of two hex signatures. */
const safeEqualHex = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch (_) {
    return false;
  }
};

const toPaise = (rupees) => Math.round(Number(rupees) * 100);

let razorpayClient = null;
const getRazorpay = () => {
  if (!razorpayClient) {
    const Razorpay = require('razorpay');
    razorpayClient = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  }
  return razorpayClient;
};

const checkoutPayload = (order) => ({
  keyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayOrderId: order.razorpayOrderId,
  amount: toPaise(order.grandTotal),
  currency: 'INR',
  orderNumber: order.orderNumber,
  grandTotal: order.grandTotal,
});

/**
 * Create the Razorpay order for an internal order and its Payment record.
 */
const attachRazorpayOrder = async (order) => {
  let razorpayOrderId;
  if (hasRazorpayCredentials()) {
    try {
      const rzpOrder = await getRazorpay().orders.create({
        amount: toPaise(order.grandTotal),
        currency: 'INR',
        receipt: order.orderNumber,
        notes: { userId: String(order.user), orderNumber: order.orderNumber },
      });
      razorpayOrderId = rzpOrder.id;
    } catch (e) {
      console.error('[Razorpay] order creation failed:', e?.error?.description || e.message);
      throw new ApiError(502, 'Payment gateway is unavailable right now. Please try again in a moment.');
    }
  } else if (mockPaymentsAllowed()) {
    razorpayOrderId = `order_mock_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  } else {
    throw new ApiError(503, 'Online payments are not configured on this server.');
  }

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, razorpayOrderId: { $in: ['', null] } },
    { $set: { razorpayOrderId } },
    { new: true }
  );
  if (!updated) return Order.findById(order._id); // a parallel request attached one first

  await Payment.create({
    user: order.user,
    order: order._id,
    provider: 'RAZORPAY',
    providerOrderId: razorpayOrderId,
    amount: order.grandTotal,
    currency: 'INR',
    status: 'PENDING',
    method: 'ONLINE',
  });
  return updated;
};

/**
 * Start an online checkout. Repeating the call with the same idempotency key returns the
 * same order and Razorpay order instead of creating duplicates.
 */
const createRazorpayOrder = async (userId, addressId, couponCode = '', idempotencyKey = '') => {
  if (!hasRazorpayCredentials() && !mockPaymentsAllowed()) {
    throw new ApiError(503, 'Online payments are not configured on this server.');
  }

  const { order, existing } = await createPendingOrder(userId, {
    addressId,
    paymentMethod: 'ONLINE',
    couponCode,
    idempotencyKey,
  });

  if (existing && order.orderStatus !== 'PAYMENT_PENDING') {
    throw new ApiError(409, `This checkout was already completed as order #${order.orderNumber}.`, [], {
      orderNumber: order.orderNumber,
    });
  }

  try {
    const withRzp = order.razorpayOrderId ? order : await attachRazorpayOrder(order);
    return checkoutPayload(withRzp);
  } catch (err) {
    if (!existing) {
      // Gateway failure on a brand-new order: undo it so the cart can be retried cleanly.
      await lifecycle.cancelOrder({ _id: order._id }, { reason: 'Payment gateway error', by: 'SYSTEM', allowedStatuses: ['PAYMENT_PENDING'] }).catch(() => {});
    }
    throw err;
  }
};

/**
 * Re-open payment for an order that is still awaiting payment (e.g. after a failed attempt
 * or a closed payment window). Razorpay accepts multiple attempts on one order.
 */
const retryRazorpayPayment = async (userId, orderNumber) => {
  if (typeof orderNumber !== 'string') throw new ApiError(404, 'Order not found.');
  const order = await Order.findOne({ orderNumber: orderNumber.toUpperCase(), user: userId });
  if (!order) throw new ApiError(404, 'Order not found.');
  if (order.paymentMethod !== 'ONLINE') throw new ApiError(400, 'This order is not an online payment order.');
  if (order.orderStatus !== 'PAYMENT_PENDING') {
    throw new ApiError(400, `Payment can no longer be made for this order (status: ${order.orderStatus}).`);
  }
  const withRzp = order.razorpayOrderId ? order : await attachRazorpayOrder(order);
  return checkoutPayload(withRzp);
};

/**
 * Verify the checkout handler's signature and confirm the order.
 */
const verifyRazorpayPayment = async (userId, { razorpayOrderId, razorpayPaymentId, razorpaySignature } = {}) => {
  if (typeof razorpayOrderId !== 'string' || typeof razorpayPaymentId !== 'string' || !razorpayOrderId || !razorpayPaymentId) {
    throw new ApiError(400, 'Razorpay order ID and payment ID are required');
  }

  const order = await Order.findOne({ razorpayOrderId, user: userId });
  if (!order) throw new ApiError(404, 'Order not found for this payment verification');

  const payment = await Payment.findOne({ providerOrderId: razorpayOrderId, user: userId });
  if (!payment) throw new ApiError(404, 'Payment record not found');

  let isValidSignature = false;
  if (typeof razorpaySignature === 'string' && process.env.RAZORPAY_KEY_SECRET) {
    const expected = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    isValidSignature = safeEqualHex(expected, razorpaySignature);
  }
  if (!isValidSignature && mockPaymentsAllowed() && razorpayOrderId.startsWith('order_mock_')) {
    isValidSignature = true;
  }

  if (!isValidSignature) {
    await lifecycle.recordPaymentFailure({ order, payment, reason: 'Signature verification failed', providerPaymentId: razorpayPaymentId });
    throw new ApiError(400, 'Payment verification failed: Invalid signature.');
  }

  const { order: result, outcome } = await lifecycle.confirmOnlinePayment({
    order,
    payment,
    providerPaymentId: razorpayPaymentId,
    signature: razorpaySignature || '',
    source: 'checkout',
  });

  if (outcome === 'REFUND_PENDING') {
    throw new ApiError(409, 'Your payment was received, but the order could not be fulfilled. A full refund has been initiated.', [], {
      orderNumber: result.orderNumber,
    });
  }
  return result;
};

/**
 * Razorpay webhook. Signature is mandatory; amount and currency must match the order.
 * Safe against retries and concurrent delivery alongside the checkout verify call.
 */
const handleWebhook = async (rawBody, signatureHeader, eventPayload, eventIdHeader) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    throw new ApiError(503, 'Webhook processing is not configured on this server.');
  }
  if (!rawBody || typeof signatureHeader !== 'string' || !signatureHeader) {
    throw new ApiError(400, 'Missing webhook signature.');
  }
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  if (!safeEqualHex(expected, signatureHeader)) {
    throw new ApiError(400, 'Invalid webhook signature');
  }

  const payload = eventPayload || {};
  const eventType = typeof payload.event === 'string' ? payload.event : 'unknown';
  // Razorpay sends a unique id per event in the x-razorpay-event-id header.
  const eventId =
    (typeof eventIdHeader === 'string' && eventIdHeader) ||
    (typeof payload.event_id === 'string' && payload.event_id) ||
    `rzp_${crypto.createHash('sha256').update(rawBody).digest('hex')}`;

  if (await WebhookEvent.exists({ eventId })) {
    return { status: 'already_processed' };
  }

  const paymentEntity = payload.payload?.payment?.entity || {};
  const orderEntity = payload.payload?.order?.entity || {};
  const razorpayOrderId = paymentEntity.order_id || orderEntity.id;
  let result = { status: 'ignored', eventType };

  if (eventType.startsWith('payment_link.')) {
    // Payment links for bills / customer accounts, else links sent from an enquiry
    // (lazy require: both services import this file).
    result = (await require('./billingPayLinks').handleWebhook(eventType, payload)) || (await require('./enquiryPaymentService').handlePaymentLinkWebhook(eventType, payload));
  } else if (razorpayOrderId && typeof razorpayOrderId === 'string') {
    const order = await Order.findOne({ razorpayOrderId });
    const payment = await Payment.findOne({ providerOrderId: razorpayOrderId });

    if (order && payment) {
      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        const amountPaise = Number(paymentEntity.amount ?? orderEntity.amount_paid ?? orderEntity.amount);
        const currency = paymentEntity.currency || orderEntity.currency || 'INR';
        const expectedPaise = toPaise(order.grandTotal);

        if (amountPaise !== expectedPaise || currency !== 'INR') {
          await Payment.updateOne(
            { _id: payment._id },
            { $set: { 'metadata.amountMismatch': { received: amountPaise, currency, expected: expectedPaise, eventId } } }
          );
          await lifecycle.flagRefund(order, null, `Webhook amount mismatch: received ${amountPaise} ${currency}, expected ${expectedPaise} INR. Investigate before fulfilling.`);
          console.error(`[Webhook] Amount mismatch for ${order.orderNumber}: got ${amountPaise} ${currency}, expected ${expectedPaise}`);
          result = { status: 'amount_mismatch' };
        } else {
          const { outcome } = await lifecycle.confirmOnlinePayment({
            order,
            payment,
            providerPaymentId: paymentEntity.id,
            source: 'webhook',
          });
          result = { status: 'processed', outcome };
        }
      } else if (eventType === 'payment.failed') {
        await lifecycle.recordPaymentFailure({
          order,
          payment,
          reason: paymentEntity.error_description || 'Payment failed',
          providerPaymentId: paymentEntity.id,
        });
        result = { status: 'processed', outcome: 'FAILED_RECORDED' };
      }
    } else {
      result = { status: 'unknown_order' };
    }
  }

  try {
    await WebhookEvent.create({ eventId, eventType, payload: { razorpayOrderId, result } });
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
  return result;
};

/** Test hook: replace the Razorpay SDK client with a fake. */
const setRazorpayClientForTests = (client) => {
  razorpayClient = client;
};

module.exports = {
  hasRazorpayCredentials,
  getRazorpay,
  setRazorpayClientForTests,
  createRazorpayOrder,
  retryRazorpayPayment,
  verifyRazorpayPayment,
  handleWebhook,
  safeEqualHex,
};
