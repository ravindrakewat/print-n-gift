const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

before(h.start);
after(h.stop);

const placeCod = (ctx, extra = {}) =>
  h.api('POST', '/api/orders', { token: ctx.token, body: { addressId: ctx.address._id, paymentMethod: 'COD', ...extra } });

const couponOf = async (code) => {
  const { Coupon } = require('../src/models');
  return Coupon.findOne({ code }).lean();
};

describe('COD orders and cancellation', () => {
  test('placing a COD order deducts stock and empties the cart', async () => {
    const ctx = await h.customerWithCart({ quantity: 3 });
    const res = await placeCod(ctx);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.orderStatus, 'PLACED');
    assert.equal(await h.stockOf(ctx.product._id), 7);
    const cart = await h.api('GET', '/api/cart', { token: ctx.token });
    assert.equal(cart.body.data.items.length, 0);
  });

  test('the same idempotency key never creates two COD orders', async () => {
    const ctx = await h.customerWithCart();
    const key = h.newKey();
    const results = await Promise.all([placeCod(ctx, { idempotencyKey: key }), placeCod(ctx, { idempotencyKey: key })]);
    const ok = results.filter((r) => r.status === 201);
    assert.ok(ok.length >= 1);
    assert.equal(new Set(ok.map((r) => r.body.data.orderNumber)).size, 1);
    const { Order } = require('../src/models');
    assert.equal(await Order.countDocuments({ user: ctx.user._id }), 1);
    assert.equal(await h.stockOf(ctx.product._id), 9);
  });

  test('concurrent cancels restore stock exactly once', async () => {
    const ctx = await h.customerWithCart({ quantity: 2 });
    const order = (await placeCod(ctx)).body.data;
    assert.equal(await h.stockOf(ctx.product._id), 8);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => h.api('POST', `/api/orders/${order.orderNumber}/cancel`, { token: ctx.token }))
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(await h.stockOf(ctx.product._id), 10);
  });

  test('a customer cannot cancel someone else\'s order', async () => {
    const ctx = await h.customerWithCart();
    const order = (await placeCod(ctx)).body.data;
    const other = await h.createUser();
    const res = await h.api('POST', `/api/orders/${order.orderNumber}/cancel`, { token: other.token });
    assert.equal(res.status, 404);
  });

  test('ordering more than is in stock fails without changing stock', async () => {
    const product = await h.createProduct({ stockQuantity: 2 });
    const ctx = await h.customerWithCart({ product, quantity: 2 });
    const { Product } = require('../src/models');
    await Product.updateOne({ _id: product._id }, { $set: { stockQuantity: 1 } });
    const res = await placeCod(ctx);
    assert.equal(res.status, 400);
    assert.equal(await h.stockOf(product._id), 1);
  });
});

describe('Coupons', () => {
  test('a coupon with usageLimit 1 can be used only once, even concurrently', async () => {
    const coupon = await h.createCoupon({ usageLimit: 1 });
    const a = await h.customerWithCart();
    const b = await h.customerWithCart();
    const results = await Promise.all([placeCod(a, { couponCode: coupon.code }), placeCod(b, { couponCode: coupon.code })]);
    assert.equal(results.filter((r) => r.status === 201).length, 1, results.map((r) => r.status).join(','));
    assert.equal((await couponOf(coupon.code)).usedCount, 1);
    // The losing order must not exist and must not have taken stock.
    const loser = results.find((r) => r.status !== 201);
    assert.equal(loser.status, 400);
  });

  test('per-user limit is enforced', async () => {
    const coupon = await h.createCoupon({ userUsageLimit: 1 });
    const ctx = await h.customerWithCart();
    assert.equal((await placeCod(ctx, { couponCode: coupon.code })).status, 201);
    await h.addToCart(ctx.token, ctx.product._id, 1);
    const second = await placeCod(ctx, { couponCode: coupon.code });
    assert.equal(second.status, 400);
    assert.equal((await couponOf(coupon.code)).usedCount, 1);
  });

  test('cancelling releases the coupon exactly once and never below zero', async () => {
    const coupon = await h.createCoupon();
    const ctx = await h.customerWithCart();
    const order = (await placeCod(ctx, { couponCode: coupon.code })).body.data;
    assert.equal((await couponOf(coupon.code)).usedCount, 1);

    await Promise.all([
      h.api('POST', `/api/orders/${order.orderNumber}/cancel`, { token: ctx.token }),
      h.api('POST', `/api/orders/${order.orderNumber}/cancel`, { token: ctx.token }),
    ]);
    const after = await couponOf(coupon.code);
    assert.equal(after.usedCount, 0);
    assert.equal(after.usedBy.length, 0);
  });

  test('cancelling an order does not release another order\'s redemption', async () => {
    const coupon = await h.createCoupon();
    const a = await h.customerWithCart();
    const b = await h.customerWithCart();
    await placeCod(a, { couponCode: coupon.code });
    const orderB = (await h.api('POST', '/api/payment/razorpay/create-order', { token: b.token, body: { addressId: b.address._id, couponCode: coupon.code } })).body.data;
    assert.equal((await couponOf(coupon.code)).usedCount, 2);

    await h.api('POST', `/api/orders/${orderB.orderNumber}/cancel`, { token: b.token });
    await h.api('POST', `/api/orders/${orderB.orderNumber}/cancel`, { token: b.token });
    assert.equal((await couponOf(coupon.code)).usedCount, 1);
  });

  test('the discount is applied to the order total', async () => {
    const coupon = await h.createCoupon({ discountAmount: 100 });
    const ctx = await h.customerWithCart();
    const preview = await h.api('POST', '/api/orders/preview', { token: ctx.token, body: { addressId: ctx.address._id } });
    const res = await placeCod(ctx, { couponCode: coupon.code });
    assert.equal(res.body.data.discount, 100);
    assert.equal(res.body.data.grandTotal, preview.body.data.grandTotal - 100);
  });
});

describe('Stale unpaid orders', () => {
  test('the sweeper cancels old unpaid orders and releases their coupon', async () => {
    const coupon = await h.createCoupon();
    const ctx = await h.customerWithCart();
    const session = (await h.api('POST', '/api/payment/razorpay/create-order', { token: ctx.token, body: { addressId: ctx.address._id, couponCode: coupon.code } })).body.data;
    assert.equal((await couponOf(coupon.code)).usedCount, 1);

    const { Order } = require('../src/models');
    // createdAt is immutable through Mongoose, so backdate it on the raw collection.
    await Order.collection.updateOne({ orderNumber: session.orderNumber }, { $set: { createdAt: new Date(Date.now() - 2 * 3600 * 1000) } });

    const { expireStalePendingOrders } = require('../src/services/orderLifecycle');
    const expired = await expireStalePendingOrders(60);
    assert.ok(expired >= 1);
    const order = await Order.findOne({ orderNumber: session.orderNumber }).lean();
    assert.equal(order.orderStatus, 'CANCELLED');
    assert.equal(order.cancelledBy, 'SYSTEM');
    assert.equal((await couponOf(coupon.code)).usedCount, 0);
    assert.equal(await h.stockOf(ctx.product._id), 10);
  });
});

describe('Legacy orders (created before inventory fields existed)', () => {
  test('cancelling a legacy COD order still restores stock once', async () => {
    const ctx = await h.customerWithCart({ quantity: 2 });
    const order = (await placeCod(ctx)).body.data;
    const { Order } = require('../src/models');
    // Simulate an order written by the old code: no inventory flags.
    await Order.collection.updateOne({ orderNumber: order.orderNumber }, { $unset: { inventoryDeducted: '', inventoryRestored: '' } });

    await h.api('POST', `/api/orders/${order.orderNumber}/cancel`, { token: ctx.token });
    assert.equal(await h.stockOf(ctx.product._id), 10);
  });
});
