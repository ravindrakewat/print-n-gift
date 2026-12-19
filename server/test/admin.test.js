const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let admin;
before(async () => {
  await h.start();
  admin = await h.createUser({ role: 'admin' });
});
after(h.stop);

const placeCod = async () => {
  const ctx = await h.customerWithCart();
  const res = await h.api('POST', '/api/orders', { token: ctx.token, body: { addressId: ctx.address._id, paymentMethod: 'COD' } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { ...ctx, order: res.body.data };
};

const setStatus = (orderNumber, body) =>
  h.api('PATCH', `/api/admin/orders/${orderNumber}/status`, { token: admin.token, body });

describe('Admin search and lists (previously crashed with "$or is not defined")', () => {
  for (const path of ['/api/admin/products', '/api/admin/inventory', '/api/admin/orders', '/api/admin/customers', '/api/admin/reviews', '/api/admin/payments']) {
    test(`${path}?search= works, including regex special characters`, async () => {
      for (const search of ['cake', 'a+b(c', '.*']) {
        const res = await h.api('GET', `${path}?search=${encodeURIComponent(search)}`, { token: admin.token });
        assert.equal(res.status, 200, `${search}: ${JSON.stringify(res.body)}`);
        assert.ok(Array.isArray(res.body.data));
        assert.ok(res.body.pagination, 'pagination metadata is returned');
      }
    });
  }

  test('a non-string search value is ignored instead of becoming a query operator', async () => {
    const res = await h.api('GET', '/api/admin/orders?search[$ne]=x&orderStatus[$ne]=x', { token: admin.token });
    assert.equal(res.status, 200);
  });

  test('inventory status filter works (stockStatus is a virtual, not a stored field)', async () => {
    await h.createProduct({ name: 'Out Cake', stockQuantity: 0 });
    await h.createProduct({ name: 'Low Cake', stockQuantity: 2, lowStockThreshold: 5 });
    const out = await h.api('GET', '/api/admin/inventory?status=OUT_OF_STOCK', { token: admin.token });
    const low = await h.api('GET', '/api/admin/inventory?status=LOW_STOCK', { token: admin.token });
    assert.ok(out.body.data.length >= 1);
    assert.ok(out.body.data.every((p) => p.stockStatus === 'OUT_OF_STOCK'));
    assert.ok(low.body.data.every((p) => p.stockStatus === 'LOW_STOCK'));
    const report = await h.api('GET', '/api/admin/reports/inventory', { token: admin.token });
    assert.ok(report.body.data.outOfStock >= 1);
  });

  test('sales report with a date range works (previously crashed with "$gte is not defined")', async () => {
    await placeCod();
    const today = new Date().toISOString().slice(0, 10);
    const res = await h.api('GET', `/api/admin/reports/sales?from=${today}&to=${today}`, { token: admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.totalOrders >= 1);
    const bad = await h.api('GET', '/api/admin/reports/sales?from=not-a-date', { token: admin.token });
    assert.equal(bad.status, 400);
  });

  test('admin product detail returns the full document for editing', async () => {
    const p = await h.createProduct({ costPrice: 123 });
    const res = await h.api('GET', `/api/admin/products/${p._id}`, { token: admin.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.costPrice, 123);
    assert.equal(res.body.data.description, 'A test cake');
  });
});

describe('Admin authorization', () => {
  test('customers get 403 on admin endpoints; anonymous gets 401', async () => {
    const customer = await h.createUser();
    assert.equal((await h.api('GET', '/api/admin/dashboard', { token: customer.token })).status, 403);
    assert.equal((await h.api('GET', '/api/admin/dashboard')).status, 401);
    assert.equal((await h.api('POST', '/api/products', { token: customer.token, body: {} })).status, 403);
  });

  test('admin cannot deactivate their own or another admin account', async () => {
    const self = await h.api('PATCH', `/api/admin/customers/${admin.user._id}/status`, { token: admin.token, body: { isActive: false } });
    assert.equal(self.status, 400);
    const other = await h.createUser({ role: 'admin' });
    const res = await h.api('PATCH', `/api/admin/customers/${other.user._id}/status`, { token: admin.token, body: { isActive: false } });
    assert.equal(res.status, 403);
  });

  test('deactivating a customer signs them out', async () => {
    const customer = await h.createUser();
    const res = await h.api('PATCH', `/api/admin/customers/${customer.user._id}/status`, { token: admin.token, body: { isActive: false } });
    assert.equal(res.status, 200);
    assert.equal((await h.api('GET', '/api/auth/me', { token: customer.token })).status, 401);
  });
});

describe('Admin order status changes', () => {
  test('cannot confirm or ship an unpaid online order', async () => {
    const ctx = await h.customerWithCart();
    const session = (await h.api('POST', '/api/payment/razorpay/create-order', { token: ctx.token, body: { addressId: ctx.address._id } })).body.data;
    for (const status of ['CONFIRMED', 'PACKED', 'SHIPPED']) {
      const res = await setStatus(session.orderNumber, { orderStatus: status });
      assert.equal(res.status, 400, status);
    }
    const ship = await h.api('POST', `/api/admin/orders/${session.orderNumber}/shipments`, { token: admin.token, body: { carrier: 'X' } });
    assert.equal(ship.status, 400);
  });

  test('cannot mark an online order paid manually', async () => {
    const ctx = await h.customerWithCart();
    const session = (await h.api('POST', '/api/payment/razorpay/create-order', { token: ctx.token, body: { addressId: ctx.address._id } })).body.data;
    const res = await setStatus(session.orderNumber, { paymentStatus: 'PAID' });
    assert.equal(res.status, 400);
  });

  test('admin cancellation restores stock and releases the coupon', async () => {
    const coupon = await h.createCoupon();
    const ctx = await h.customerWithCart({ quantity: 2 });
    const order = (await h.api('POST', '/api/orders', { token: ctx.token, body: { addressId: ctx.address._id, paymentMethod: 'COD', couponCode: coupon.code } })).body.data;
    assert.equal(await h.stockOf(ctx.product._id), 8);

    const res = await setStatus(order.orderNumber, { orderStatus: 'CANCELLED', reason: 'Out of delivery area' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.cancelledBy, 'ADMIN');
    assert.equal(await h.stockOf(ctx.product._id), 10);
    const { Coupon } = require('../src/models');
    assert.equal((await Coupon.findById(coupon._id).lean()).usedCount, 0);
  });

  test('cancelling a paid online order flags a refund', async () => {
    const ctx = await h.customerWithCart();
    const s = (await h.api('POST', '/api/payment/razorpay/create-order', { token: ctx.token, body: { addressId: ctx.address._id } })).body.data;
    await h.sendWebhook(h.capturedEvent(s.razorpayOrderId, s.amount));
    const res = await setStatus(s.orderNumber, { orderStatus: 'CANCELLED' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.paymentStatus, 'REFUND_PENDING');
    assert.equal(await h.stockOf(ctx.product._id), 10);

    const refunded = await setStatus(s.orderNumber, { paymentStatus: 'REFUNDED' });
    assert.equal(refunded.body.data.paymentStatus, 'REFUNDED');
  });

  test('COD lifecycle: confirm → ship → deliver marks the order and payment paid', async () => {
    const { order } = await placeCod();
    for (const status of ['CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED']) {
      const res = await setStatus(order.orderNumber, { orderStatus: status });
      assert.equal(res.status, 200, `${status}: ${JSON.stringify(res.body)}`);
    }
    const { Order, Payment } = require('../src/models');
    const saved = await Order.findOne({ orderNumber: order.orderNumber }).lean();
    assert.equal(saved.paymentStatus, 'PAID');
    assert.equal((await Payment.findOne({ order: saved._id }).lean()).status, 'PAID');
  });

  test('invalid transitions are rejected', async () => {
    const { order } = await placeCod();
    assert.equal((await setStatus(order.orderNumber, { orderStatus: 'DELIVERED' })).status, 400);
    assert.equal((await setStatus(order.orderNumber, { orderStatus: 'BOGUS' })).status, 400);
    await setStatus(order.orderNumber, { orderStatus: 'CANCELLED' });
    assert.equal((await setStatus(order.orderNumber, { orderStatus: 'CONFIRMED' })).status, 400);
  });
});

describe('Admin coupons and banners', () => {
  test('coupon input is validated and unknown fields are ignored', async () => {
    const bad = await h.api('POST', '/api/admin/coupons', { token: admin.token, body: { code: 'X', discountAmount: 150, discountType: 'percentage' } });
    assert.equal(bad.status, 400);
    const ok = await h.api('POST', '/api/admin/coupons', {
      token: admin.token,
      body: { code: 'welcome10', discountAmount: 10, discountType: 'percentage', expiryDate: '2099-01-01', usedCount: 999 },
    });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.data.code, 'WELCOME10');
    assert.equal(ok.body.data.usedCount, 0);
    const upd = await h.api('PATCH', `/api/admin/coupons/${ok.body.data._id}`, { token: admin.token, body: { usedCount: 50, isActive: false } });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.data.usedCount, 0);
    assert.equal(upd.body.data.isActive, false);
  });

  test('banner links cannot be javascript: URLs', async () => {
    const res = await h.api('POST', '/api/admin/banners', {
      token: admin.token,
      body: { title: 'Sale', imageUrl: 'https://example.com/a.jpg', linkUrl: 'javascript:alert(1)' },
    });
    assert.equal(res.status, 400);
  });
});

describe('Invoices', () => {
  test('an invoice can be generated before store settings are filled in, with no fictional seller details', async () => {
    const { StoreSettings } = require('../src/models');
    await StoreSettings.deleteMany({});
    const { token, order } = await placeCod();
    const res = await h.api('GET', `/api/orders/${order.orderNumber}/invoice/data`, { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const seller = JSON.stringify(res.body.data.sellerSnapshot || res.body.data.seller || res.body.data);
    assert.ok(!/Herbal/i.test(seller), 'no herbal-era placeholder seller');
  });

  test('a customer cannot fetch another customer’s invoice (404, not 403)', async () => {
    const { order } = await placeCod();
    const other = await h.createUser();
    const res = await h.api('GET', `/api/orders/${order.orderNumber}/invoice/data`, { token: other.token });
    assert.equal(res.status, 404);
  });
});

describe('Public store settings', () => {
  test('exposes shipping thresholds and the email-reset flag, nothing sensitive', async () => {
    const res = await h.api('GET', '/api/settings/public');
    assert.equal(res.status, 200);
    assert.equal(typeof res.body.data.freeShippingThreshold, 'number');
    assert.equal(res.body.data.passwordResetByEmail, false);
    assert.equal(res.body.data.gstin, undefined);
  });
});

describe('Product management', () => {
  test('admin can create a product with HSN code and GST rate', async () => {
    const { Category } = require('../src/models');
    const cat = (await Category.findOne()) || (await Category.create({ name: 'Cakes X', slug: 'cakes-x' }));
    const res = await h.api('POST', '/api/products', {
      token: admin.token,
      body: { name: 'GST Cake', sku: 'GST-CAKE-1', category: String(cat._id), description: 'd', mrp: 500, sellingPrice: 450, stockQuantity: 3, hsnCode: '1905', gstRate: 5, taxInclusive: true },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.gstRate, 5);
    const bad = await h.api('POST', '/api/products', { token: admin.token, body: { name: 'Bad', sku: 'BAD-1', category: String(cat._id), description: 'd', mrp: 5, sellingPrice: 4, gstRate: 40 } });
    assert.equal(bad.status, 400);
  });

  test('admin product list sends photo URLs, not duplicate inline image data', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const active = await h.createProduct({ name: 'Inline Active', thumbnail: png, images: [{ url: png }, { url: png }] });
    const hidden = await h.createProduct({ name: 'Inline Hidden', isActive: false, thumbnail: '', images: [{ url: png }] });
    const linked = await h.createProduct({ name: 'Linked Photo', thumbnail: 'https://example.com/a.jpg', images: [{ url: 'https://example.com/a.jpg' }] });

    const res = await h.api('GET', '/api/admin/products?limit=100&sort=newest', { token: admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
    const row = (id) => res.body.data.find((p) => String(p._id) === String(id));

    const a = row(active._id);
    assert.match(a.thumbnail, /\/api\/media\/products\/[0-9a-f]{24}\/img-0\?v=/);
    assert.equal(a.images.length, 1);
    assert.equal(a.images[0].url, a.thumbnail);
    assert.ok(a.category && a.category.name, 'category is populated');
    assert.ok(a.stockStatus);
    const img = await h.api('GET', new URL(a.thumbnail).pathname + new URL(a.thumbnail).search);
    assert.equal(img.status, 200);
    assert.match(img.headers.get('cdn-cache-control') || '', /max-age=31536000/, 'CDN may cache versioned photos');

    const hRow = row(hidden._id);
    assert.equal(hRow.thumbnail, png, 'hidden products keep one inline photo (media route is public-only)');
    assert.equal(hRow.images.length, 0);

    assert.equal(row(linked._id).thumbnail, 'https://example.com/a.jpg');
    assert.ok(!JSON.stringify(res.body).includes('data:image/~'), 'no internal stubs leak');
  });

  test('admin can create and edit a per-sq-ft product (priceUnit)', async () => {
    const { Category } = require('../src/models');
    const cat = (await Category.findOne()) || (await Category.create({ name: 'Boards X', slug: 'boards-x' }));
    const res = await h.api('POST', '/api/products', {
      token: admin.token,
      body: { name: 'Flex Test', sku: 'FLEX-T-1', category: String(cat._id), description: 'd', mrp: 20, sellingPrice: 15, priceUnit: 'SQFT' },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.priceUnit, 'SQFT');
    const edit = await h.api('PATCH', `/api/products/${res.body.data._id}`, { token: admin.token, body: { priceUnit: 'PIECE' } });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    assert.equal(edit.body.data.priceUnit, 'PIECE');
    const bad = await h.api('PATCH', `/api/products/${res.body.data._id}`, { token: admin.token, body: { priceUnit: 'KG' } });
    assert.equal(bad.status, 400);
  });
});

describe('Delete a product (owner only)', () => {
  test('removes the product, its reviews and cart/wishlist entries; old orders keep their copy', async () => {
    const { Product, Review, Cart, Wishlist, Order } = require('../src/models');
    const product = await h.createProduct({ name: 'Delete Me Mug' });
    const ctx = await h.customerWithCart({ product });
    const res = await h.api('POST', '/api/orders', { token: ctx.token, body: { addressId: ctx.address._id, paymentMethod: 'COD' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    await h.addToCart(ctx.token, product._id);
    await Wishlist.create({ user: ctx.user._id, products: [product._id] });
    await Review.create({ product: product._id, user: ctx.user._id, name: 'A', rating: 5, comment: 'Nice' });

    const staff = await h.createUser({ role: 'staff' });
    const denied = await h.api('DELETE', `/api/products/${product._id}`, { token: staff.token });
    assert.equal(denied.status, 403);
    assert.ok(await Product.exists({ _id: product._id }), 'staff cannot delete');

    const del = await h.api('DELETE', `/api/products/${product._id}`, { token: admin.token });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    assert.equal(await Product.exists({ _id: product._id }), null);
    assert.equal(await Review.countDocuments({ product: product._id }), 0);
    assert.equal(await Cart.countDocuments({ 'items.product': product._id }), 0);
    assert.equal(await Wishlist.countDocuments({ products: product._id }), 0);
    const order = await Order.findOne({ orderNumber: res.body.data.orderNumber }).lean();
    assert.equal(order.items[0].name, 'Delete Me Mug');
    const view = await h.api('GET', `/api/orders/${res.body.data.orderNumber}`, { token: ctx.token });
    assert.equal(view.status, 200, JSON.stringify(view.body));
    const cart = await h.api('GET', '/api/cart', { token: ctx.token });
    assert.equal(cart.status, 200);

    const again = await h.api('DELETE', `/api/products/${product._id}`, { token: admin.token });
    assert.equal(again.status, 404);
  });
});
