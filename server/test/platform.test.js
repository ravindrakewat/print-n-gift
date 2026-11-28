const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

before(h.start);
after(h.stop);

describe('Reviews', () => {
  test('an admin can post a review without a delivered order (previously a 500)', async () => {
    const admin = await h.createUser({ role: 'admin' });
    const product = await h.createProduct();
    const res = await h.api('POST', `/api/products/${product._id}/reviews`, { token: admin.token, body: { rating: 5, comment: 'Lovely' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.isVerifiedPurchase, false);
  });

  test('customers without a delivered order cannot review', async () => {
    const customer = await h.createUser();
    const product = await h.createProduct();
    const res = await h.api('POST', `/api/products/${product._id}/reviews`, { token: customer.token, body: { rating: 5, comment: 'x' } });
    assert.equal(res.status, 403);
  });

  test('editing an approved review sends it back to moderation', async () => {
    const admin = await h.createUser({ role: 'admin' });
    const product = await h.createProduct();
    const created = (await h.api('POST', `/api/products/${product._id}/reviews`, { token: admin.token, body: { rating: 4, comment: 'Good' } })).body.data;
    await h.api('PATCH', `/api/admin/reviews/${created._id}/status`, { token: admin.token, body: { status: 'Approved' } });

    const edited = await h.api('PATCH', `/api/reviews/${created._id}`, { token: admin.token, body: { comment: 'Changed text' } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.data.status, 'Pending');
    const publicList = await h.api('GET', `/api/products/${product._id}/reviews`);
    assert.equal(publicList.body.data.length, 0);
  });

  test('invalid ratings are rejected', async () => {
    const admin = await h.createUser({ role: 'admin' });
    const product = await h.createProduct();
    for (const rating of [0, 6, 3.5, 'abc']) {
      const res = await h.api('POST', `/api/products/${product._id}/reviews`, { token: admin.token, body: { rating, comment: 'x' } });
      assert.equal(res.status, 400, String(rating));
    }
  });
});

describe('Cart quantities', () => {
  test('numeric strings are converted, not concatenated', async () => {
    const product = await h.createProduct({ stockQuantity: 50 });
    const { token } = await h.createUser();
    await h.addToCart(token, product._id, 1);
    const res = await h.api('POST', '/api/cart/items', { token, body: { productId: String(product._id), quantity: '2' } });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.items[0].quantity, 3);
  });

  test('fractional, zero and excessive quantities are rejected', async () => {
    const product = await h.createProduct({ stockQuantity: 500 });
    const { token } = await h.createUser();
    for (const quantity of ['1.5', 0, -1, 100]) {
      const res = await h.api('POST', '/api/cart/items', { token, body: { productId: String(product._id), quantity } });
      assert.equal(res.status, 400, String(quantity));
    }
  });
});

describe('Addresses', () => {
  test('updates are validated', async () => {
    const { token } = await h.createUser();
    const address = await h.createAddress(token);
    const bad = await h.api('PATCH', `/api/users/me/addresses/${address._id}`, { token, body: { pincode: '12' } });
    assert.equal(bad.status, 400);
    const badType = await h.api('PATCH', `/api/users/me/addresses/${address._id}`, { token, body: { city: { $gt: '' } } });
    assert.equal(badType.status, 400);
    const ok = await h.api('PATCH', `/api/users/me/addresses/${address._id}`, { token, body: { city: 'Pune', phone: '+91 98765 43210' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.city, 'Pune');
    assert.equal(ok.body.data.phone, '9876543210');
  });

  test('a customer cannot read or edit another customer\'s address', async () => {
    const a = await h.createUser();
    const b = await h.createUser();
    const address = await h.createAddress(a.token);
    assert.equal((await h.api('GET', `/api/users/me/addresses/${address._id}`, { token: b.token })).status, 404);
    assert.equal((await h.api('PATCH', `/api/users/me/addresses/${address._id}`, { token: b.token, body: { city: 'X' } })).status, 404);
  });
});

describe('Authentication', () => {
  test('register → me → refresh → logout', async () => {
    const email = `new_${Date.now()}@example.com`;
    const reg = await h.api('POST', '/api/auth/register', {
      body: { firstName: 'New', lastName: 'User', email, phone: '9876543210', password: 'Password123' },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    const cookie = reg.headers.get('set-cookie');
    assert.match(cookie, /refreshToken=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Path=\/api\/auth/);

    const me = await h.api('GET', '/api/auth/me', { token: reg.body.data.accessToken });
    assert.equal(me.body.data.user.email, email);

    const cookieHeader = cookie.split(';')[0];
    const noHeader = await h.api('POST', '/api/auth/refresh', { headers: { Cookie: cookieHeader } });
    assert.equal(noHeader.status, 403, 'refresh requires X-Requested-With');

    const refreshed = await h.api('POST', '/api/auth/refresh', { headers: { Cookie: cookieHeader, 'X-Requested-With': 'XMLHttpRequest' } });
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.body.data.accessToken);

    const reuse = await h.api('POST', '/api/auth/refresh', { headers: { Cookie: cookieHeader, 'X-Requested-With': 'XMLHttpRequest' } });
    assert.equal(reuse.status, 401, 'a rotated refresh token cannot be reused');
  });

  test('malformed login bodies return 400, not 500', async () => {
    for (const body of [{ email: { $gt: '' }, password: 'x' }, { email: 'a@b.co', password: { $gt: '' } }, {}]) {
      const res = await h.api('POST', '/api/auth/login', { body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });

  test('wrong password and unknown email give the same response', async () => {
    const { user } = await h.createUser();
    const a = await h.api('POST', '/api/auth/login', { body: { email: user.email, password: 'WrongPass123' } });
    const b = await h.api('POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'WrongPass123' } });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.message, b.body.message);
  });

  test('expired and forged access tokens are rejected', async () => {
    const jwt = require('jsonwebtoken');
    const { user } = await h.createUser();
    const expired = jwt.sign({ id: user._id, role: 'user' }, process.env.JWT_SECRET, { expiresIn: -10 });
    const forged = jwt.sign({ id: user._id, role: 'admin' }, 'some-other-secret');
    assert.equal((await h.api('GET', '/api/auth/me', { token: expired })).status, 401);
    assert.equal((await h.api('GET', '/api/admin/dashboard', { token: forged })).status, 401);
  });
});

describe('Platform hardening', () => {
  test('public health check does not reveal infrastructure details', async () => {
    const pub = await h.api('GET', '/api/health');
    assert.equal(pub.status, 200);
    assert.equal(pub.body.database, undefined);
    assert.equal(pub.body.environment, undefined);
    const priv = await h.api('GET', '/api/health', { headers: { 'x-health-token': process.env.HEALTH_CHECK_TOKEN } });
    assert.equal(priv.body.database.status, 'Connected');
  });

  test('CORS rejects unknown origins and allows the storefront', async () => {
    const bad = await h.api('GET', '/api/products', { headers: { Origin: 'https://evil.vercel.app' } });
    assert.equal(bad.status, 403);
    const good = await h.api('GET', '/api/products', { headers: { Origin: 'https://shop.example.in' } });
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('access-control-allow-origin'), 'https://shop.example.in');
  });

  test('oversized and malformed JSON bodies are rejected cleanly', async () => {
    const big = await h.api('POST', '/api/auth/login', { raw: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(2 * 1024 * 1024) }) });
    assert.equal(big.status, 413);
    const malformed = await h.api('POST', '/api/auth/login', { raw: '{"email":' });
    assert.equal(malformed.status, 400);
  });

  test('inline product images are served as cacheable files, not embedded in listings', async () => {
    const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const product = await h.createProduct({ thumbnail: pixel, images: [{ url: pixel }] });
    const res = await h.api('GET', `/api/products/${product.slug}`);
    assert.match(res.body.data.thumbnail, /\/api\/media\/products\/[a-f0-9]{24}\/thumb\?v=/);
    assert.ok(!JSON.stringify(res.body).includes('base64'));

    const img = await fetch(res.body.data.thumbnail);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.match(img.headers.get('cache-control'), /immutable/);

    const admin = await h.createUser({ role: 'admin' });
    const adminView = await h.api('GET', `/api/admin/products/${product._id}`, { token: admin.token });
    assert.equal(adminView.body.data.thumbnail, pixel, 'admin edit form receives the original value');
  });
});
