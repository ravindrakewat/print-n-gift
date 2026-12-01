/**
 * Shared test harness: in-memory MongoDB, the real Express app on a random port, a fake
 * Razorpay client, and fixture builders. Never touches a real database.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_that_is_definitely_longer_than_32_chars';
process.env.RAZORPAY_KEY_ID = 'rzp_test_fake';
process.env.RAZORPAY_KEY_SECRET = 'razorpay_test_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'razorpay_webhook_test_secret';
process.env.HEALTH_CHECK_TOKEN = 'health_token_for_tests';
process.env.CLIENT_URL = 'https://shop.example.in';
delete process.env.MONGO_URI;

const crypto = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;
let server;
let baseUrl;
let rzpCounter = 0;

// Payment links created through the fake client; tests can mark them paid.
const fakeLinks = new Map();
const fakeRazorpay = {
  paymentLink: {
    create: async (body) => {
      rzpCounter += 1;
      const link = { id: `plink_test_${rzpCounter}`, short_url: `https://rzp.io/i/test${rzpCounter}`, status: 'created', amount: body.amount, amount_paid: 0, reference_id: body.reference_id, payments: [], body };
      fakeLinks.set(link.id, link);
      return link;
    },
    fetch: async (id) => {
      const link = fakeLinks.get(id);
      if (!link) throw Object.assign(new Error('not found'), { error: { description: 'not found' } });
      return link;
    },
    cancel: async (id) => {
      const link = fakeLinks.get(id);
      link.status = 'cancelled';
      return link;
    },
  },
  orders: {
    create: async ({ amount }) => {
      rzpCounter += 1;
      return { id: `order_test_${Date.now()}_${rzpCounter}`, amount, currency: 'INR' };
    },
  },
};

const start = async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { dbName: 'print_n_gift_test' });
  const app = require('../src/app');
  require('../src/services/paymentService').setRazorpayClientForTests(fakeRazorpay);
  const models = require('../src/models');
  await Promise.all(Object.values(models).map((m) => m.init()));
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
};

const stop = async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
};

/** Minimal HTTP client. Returns { status, body, headers }. */
const api = async (method, path, { token, body, headers = {}, raw } = {}) => {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    parsed = text;
  }
  return { status: res.status, body: parsed, headers: res.headers };
};

const signCheckout = (orderId, paymentId) =>
  crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

const signWebhook = (raw) => crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex');

/** Send a correctly signed Razorpay webhook. */
const sendWebhook = (payload, { eventId = crypto.randomUUID(), signature } = {}) => {
  const raw = JSON.stringify(payload);
  return api('POST', '/api/payment/razorpay/webhook', {
    raw,
    headers: { 'x-razorpay-signature': signature ?? signWebhook(raw), 'x-razorpay-event-id': eventId },
  });
};

const capturedEvent = (razorpayOrderId, amountPaise, paymentId = `pay_${crypto.randomBytes(6).toString('hex')}`) => ({
  event: 'payment.captured',
  payload: { payment: { entity: { id: paymentId, order_id: razorpayOrderId, amount: amountPaise, currency: 'INR', status: 'captured' } } },
});

let uniq = 0;
const nextId = () => {
  uniq += 1;
  return `${Date.now().toString(36)}${uniq}`;
};

/** Create a user directly and log in through the API. Returns { user, token }. */
const createUser = async ({ role = 'user', password = 'Password123' } = {}) => {
  const { User } = require('../src/models');
  const id = nextId();
  const user = await User.create({
    firstName: role === 'admin' ? 'Admin' : 'Test',
    lastName: `User${id}`,
    email: `${role}_${id}@example.com`,
    phone: '9876543210',
    password,
    role,
  });
  const res = await api('POST', '/api/auth/login', { body: { email: user.email, password } });
  if (res.status !== 200) throw new Error(`login failed: ${JSON.stringify(res.body)}`);
  return { user, token: res.body.data.accessToken };
};

const createProduct = async (overrides = {}) => {
  const { Product, Category } = require('../src/models');
  let category = await Category.findOne({ slug: 'test-cakes' });
  if (!category) category = await Category.create({ name: 'Test Cakes', slug: 'test-cakes', isActive: true });
  const id = nextId();
  return Product.create({
    name: `Test Cake ${id}`,
    slug: `test-cake-${id}`,
    sku: `SKU-${id}`.toUpperCase(),
    description: 'A test cake',
    category: category._id,
    mrp: 600,
    sellingPrice: 500,
    stockQuantity: 10,
    ...overrides,
  });
};

const createAddress = async (token) => {
  const res = await api('POST', '/api/users/me/addresses', {
    token,
    body: {
      fullName: 'Test Customer',
      phone: '9876543210',
      addressLine1: '12 Baker Street',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
    },
  });
  if (res.status !== 201) throw new Error(`address failed: ${JSON.stringify(res.body)}`);
  return res.body.data;
};

const addToCart = async (token, productId, quantity = 1) => {
  const res = await api('POST', '/api/cart/items', { token, body: { productId: String(productId), quantity } });
  if (res.status !== 200) throw new Error(`cart failed: ${JSON.stringify(res.body)}`);
  return res.body.data;
};

const createCoupon = async (overrides = {}) => {
  const { Coupon } = require('../src/models');
  return Coupon.create({
    code: `SAVE${nextId()}`.toUpperCase().slice(0, 20),
    discountType: 'fixed',
    discountAmount: 50,
    expiryDate: new Date(Date.now() + 86400000),
    usageLimit: 100,
    ...overrides,
  });
};

/** A customer with an address and one product in the cart. */
const customerWithCart = async ({ product, quantity = 1 } = {}) => {
  const p = product || (await createProduct());
  const { user, token } = await createUser();
  const address = await createAddress(token);
  await addToCart(token, p._id, quantity);
  return { user, token, address, product: p };
};

const stockOf = async (productId) => {
  const { Product } = require('../src/models');
  return (await Product.findById(productId).lean()).stockQuantity;
};

module.exports = {
  start,
  stop,
  api,
  signCheckout,
  signWebhook,
  sendWebhook,
  capturedEvent,
  createUser,
  createProduct,
  createAddress,
  addToCart,
  createCoupon,
  customerWithCart,
  stockOf,
  newKey: () => crypto.randomBytes(12).toString('hex'),
  fakeLinks,
  baseUrl: () => baseUrl,
  /** Simulate the customer paying a fake payment link in full. */
  payFakeLink: (id) => {
    const link = fakeLinks.get(id);
    link.status = 'paid';
    link.amount_paid = link.amount;
    link.payments = [{ payment_id: `pay_${crypto.randomBytes(5).toString('hex')}` }];
    return link;
  },
};
