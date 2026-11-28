const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

before(h.start);
after(h.stop);

const startOnlineCheckout = async (opts = {}) => {
  const ctx = await h.customerWithCart(opts);
  const res = await h.api('POST', '/api/payment/razorpay/create-order', {
    token: ctx.token,
    body: { addressId: ctx.address._id, idempotencyKey: h.newKey(), ...(opts.body || {}) },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { ...ctx, session: res.body.data };
};

const orderByNumber = async (orderNumber) => {
  const { Order } = require('../src/models');
  return Order.findOne({ orderNumber }).lean();
};

describe('Razorpay webhook security', () => {
  test('rejects a webhook with no signature header (the original bypass)', async () => {
    const { session, product } = await startOnlineCheckout();
    const raw = JSON.stringify(h.capturedEvent(session.razorpayOrderId, session.amount));
    const res = await h.api('POST', '/api/payment/razorpay/webhook', { raw });
    assert.equal(res.status, 400);
    const order = await orderByNumber(session.orderNumber);
    assert.equal(order.paymentStatus, 'PENDING');
    assert.equal(order.orderStatus, 'PAYMENT_PENDING');
    assert.equal(await h.stockOf(product._id), 10);
  });

  test('rejects a webhook with a wrong signature', async () => {
    const { session } = await startOnlineCheckout();
    const res = await h.sendWebhook(h.capturedEvent(session.razorpayOrderId, session.amount), { signature: 'deadbeef'.repeat(8) });
    assert.equal(res.status, 400);
    assert.equal((await orderByNumber(session.orderNumber)).paymentStatus, 'PENDING');
  });

  test('rejects webhooks when no webhook secret is configured', async () => {
    const saved = process.env.RAZORPAY_WEBHOOK_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    try {
      const res = await h.api('POST', '/api/payment/razorpay/webhook', { raw: '{}', headers: { 'x-razorpay-signature': 'x' } });
      assert.equal(res.status, 503);
    } finally {
      process.env.RAZORPAY_WEBHOOK_SECRET = saved;
    }
  });

  test('a correctly signed capture confirms the order and deducts stock', async () => {
    const { session, product } = await startOnlineCheckout();
    const res = await h.sendWebhook(h.capturedEvent(session.razorpayOrderId, session.amount));
    assert.equal(res.status, 200);
    const order = await orderByNumber(session.orderNumber);
    assert.equal(order.paymentStatus, 'PAID');
    assert.equal(order.orderStatus, 'CONFIRMED');
    assert.equal(await h.stockOf(product._id), 9);
  });

  test('does not confirm when the captured amount differs from the order total', async () => {
    const { session, product } = await startOnlineCheckout();
    const res = await h.sendWebhook(h.capturedEvent(session.razorpayOrderId, session.amount - 100));
    assert.equal(res.status, 200);
    assert.equal(res.body.result.status, 'amount_mismatch');
    const order = await orderByNumber(session.orderNumber);
    assert.notEqual(order.orderStatus, 'CONFIRMED');
    assert.notEqual(order.paymentStatus, 'PAID');
    assert.equal(await h.stockOf(product._id), 10);
  });

  test('replaying the same event id is a no-op', async () => {
    const { session, product } = await startOnlineCheckout();
    const event = h.capturedEvent(session.razorpayOrderId, session.amount);
    await h.sendWebhook(event, { eventId: 'evt_replay_1' });
    const second = await h.sendWebhook(event, { eventId: 'evt_replay_1' });
    assert.equal(second.body.result.status, 'already_processed');
    assert.equal(await h.stockOf(product._id), 9);
  });
});

describe('Checkout verification', () => {
  test('a valid signature confirms the order; a forged one is rejected', async () => {
    const { token, session, product } = await startOnlineCheckout();
    const paymentId = 'pay_valid_1';

    const forged = await h.api('POST', '/api/payment/razorpay/verify', {
      token,
      body: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paymentId, razorpaySignature: '0'.repeat(64) },
    });
    assert.equal(forged.status, 400);
    assert.equal((await orderByNumber(session.orderNumber)).orderStatus, 'PAYMENT_PENDING');

    const ok = await h.api('POST', '/api/payment/razorpay/verify', {
      token,
      body: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paymentId, razorpaySignature: h.signCheckout(session.razorpayOrderId, paymentId) },
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.data.orderStatus, 'CONFIRMED');
    assert.equal(await h.stockOf(product._id), 9);
  });

  test('mock payment ids are refused when real credentials are configured', async () => {
    const { token, session } = await startOnlineCheckout();
    const res = await h.api('POST', '/api/payment/razorpay/verify', {
      token,
      body: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: 'pay_mock_123', razorpaySignature: '' },
    });
    assert.equal(res.status, 400);
  });

  test('another user cannot verify my order', async () => {
    const { session } = await startOnlineCheckout();
    const other = await h.createUser();
    const res = await h.api('POST', '/api/payment/razorpay/verify', {
      token: other.token,
      body: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: 'pay_x', razorpaySignature: h.signCheckout(session.razorpayOrderId, 'pay_x') },
    });
    assert.equal(res.status, 404);
  });

  test('concurrent verify + webhook deduct stock exactly once', async () => {
    const { token, session, product } = await startOnlineCheckout({ quantity: 2 });
    const paymentId = 'pay_race_1';
    const body = { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paymentId, razorpaySignature: h.signCheckout(session.razorpayOrderId, paymentId) };

    await Promise.all([
      h.api('POST', '/api/payment/razorpay/verify', { token, body }),
      h.api('POST', '/api/payment/razorpay/verify', { token, body }),
      h.sendWebhook(h.capturedEvent(session.razorpayOrderId, session.amount, paymentId)),
      h.sendWebhook(h.capturedEvent(session.razorpayOrderId, session.amount, paymentId)),
    ]);

    assert.equal(await h.stockOf(product._id), 8, 'stock should drop by exactly the ordered quantity');
    const order = await orderByNumber(session.orderNumber);
    assert.equal(order.orderStatus, 'CONFIRMED');
    assert.equal(order.paymentStatus, 'PAID');
  });

  test('a payment arriving after the customer cancelled is flagged for refund, not confirmed', async () => {
    const { token, session, product } = await startOnlineCheckout();
    const cancel = await h.api('POST', `/api/orders/${session.orderNumber}/cancel`, { token, body: { reason: 'changed mind' } });
    assert.equal(cancel.status, 200);

    const res = await h.sendWebhook(h.capturedEvent(session.razorpayOrderId, session.amount));
    assert.equal(res.status, 200);
    const order = await orderByNumber(session.orderNumber);
    assert.equal(order.orderStatus, 'CANCELLED');
    assert.equal(order.paymentStatus, 'REFUND_PENDING');
    assert.equal(await h.stockOf(product._id), 10);
  });

  test('when stock runs out before payment, the order is marked for refund and stock is untouched', async () => {
    const product = await h.createProduct({ stockQuantity: 1 });
    const { token, session } = await startOnlineCheckout({ product });
    const { Product } = require('../src/models');
    await Product.updateOne({ _id: product._id }, { $set: { stockQuantity: 0 } });

    const paymentId = 'pay_oos';
    const res = await h.api('POST', '/api/payment/razorpay/verify', {
      token,
      body: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paymentId, razorpaySignature: h.signCheckout(session.razorpayOrderId, paymentId) },
    });
    assert.equal(res.status, 409);
    const order = await orderByNumber(session.orderNumber);
    assert.equal(order.orderStatus, 'OUT_OF_STOCK_PENDING_REFUND');
    assert.equal(order.paymentStatus, 'REFUND_PENDING');
    assert.equal(await h.stockOf(product._id), 0);
  });
});

describe('Checkout idempotency and retry', () => {
  test('repeating create-order with the same key returns the same order', async () => {
    const ctx = await h.customerWithCart();
    const key = h.newKey();
    const call = () => h.api('POST', '/api/payment/razorpay/create-order', { token: ctx.token, body: { addressId: ctx.address._id, idempotencyKey: key } });

    const results = await Promise.all([call(), call(), call()]);
    for (const r of results) assert.equal(r.status, 201, JSON.stringify(r.body));
    const numbers = new Set(results.map((r) => r.body.data.orderNumber));
    const rzpIds = new Set(results.map((r) => r.body.data.razorpayOrderId));
    assert.equal(numbers.size, 1);
    assert.equal(rzpIds.size, 1);

    const { Order } = require('../src/models');
    assert.equal(await Order.countDocuments({ user: ctx.user._id }), 1);
  });

  test('a completed checkout key cannot start a second payment', async () => {
    const ctx = await h.customerWithCart();
    const key = h.newKey();
    const first = await h.api('POST', '/api/payment/razorpay/create-order', { token: ctx.token, body: { addressId: ctx.address._id, idempotencyKey: key } });
    const s = first.body.data;
    await h.sendWebhook(h.capturedEvent(s.razorpayOrderId, s.amount));

    const again = await h.api('POST', '/api/payment/razorpay/create-order', { token: ctx.token, body: { addressId: ctx.address._id, idempotencyKey: key } });
    assert.equal(again.status, 409);
    assert.equal(again.body.data.orderNumber, s.orderNumber);
  });

  test('after a failed attempt the customer can retry and pay the same order', async () => {
    const { token, session, product } = await startOnlineCheckout();
    await h.api('POST', '/api/payment/razorpay/verify', {
      token,
      body: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: 'pay_bad', razorpaySignature: 'f'.repeat(64) },
    });
    assert.equal((await orderByNumber(session.orderNumber)).paymentStatus, 'FAILED');

    const retry = await h.api('POST', `/api/payment/razorpay/retry/${session.orderNumber}`, { token });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.data.razorpayOrderId, session.razorpayOrderId);

    const ok = await h.api('POST', '/api/payment/razorpay/verify', {
      token,
      body: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: 'pay_good', razorpaySignature: h.signCheckout(session.razorpayOrderId, 'pay_good') },
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(await h.stockOf(product._id), 9);
  });

  test('retry is refused for orders that are no longer awaiting payment', async () => {
    const { token, session } = await startOnlineCheckout();
    await h.api('POST', `/api/orders/${session.orderNumber}/cancel`, { token });
    const retry = await h.api('POST', `/api/payment/razorpay/retry/${session.orderNumber}`, { token });
    assert.equal(retry.status, 400);
  });

  test('an invalid idempotency key is rejected', async () => {
    const ctx = await h.customerWithCart();
    const res = await h.api('POST', '/api/payment/razorpay/create-order', { token: ctx.token, body: { addressId: ctx.address._id, idempotencyKey: { $ne: 1 } } });
    assert.equal(res.status, 400);
  });
});
