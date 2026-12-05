const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const mongoose = require('mongoose');
const crypto = require('crypto');

const { helmetMiddleware, apiLimiter } = require('./middleware/securityMiddleware');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');

// Import routes
const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const orderRoutes = require('./routes/orderRoutes');
const userRoutes = require('./routes/userRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const cartRoutes = require('./routes/cartRoutes');
const wishlistRoutes = require('./routes/wishlistRoutes');
const adminRoutes = require('./routes/adminRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const couponRoutes = require('./routes/couponRoutes');
const shippingRoutes = require('./routes/shippingRoutes');
const bannerRoutes = require('./routes/bannerRoutes');
const mediaRoutes = require('./routes/mediaRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const enquiryRoutes = require('./routes/enquiryRoutes');
const billingRoutes = require('./routes/billingRoutes');

const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');

// ─── Reverse proxy ───────────────────────────────────────────
// Behind Render/Railway/nginx/Cloudflare the client IP arrives in X-Forwarded-For. Without
// this, every request appears to come from the proxy and all users share one rate limit.
const parseTrustProxy = (value) => {
  if (value === undefined || value === '') return isProduction ? 1 : false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) ? n : value; // also accepts e.g. "loopback, 10.0.0.0/8"
};
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

// ─── CORS ────────────────────────────────────────────────────
// Exact allowlist plus optional regex patterns for preview deployments. Never a wildcard,
// because requests carry credentials.
const buildAllowedOrigins = () => {
  // Production storefront domains come from CLIENT_URL / EXTRA_CLIENT_URLS.
  const production = [];
  const development = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173'];
  const fromEnv = [process.env.CLIENT_URL, ...(process.env.EXTRA_CLIENT_URLS || '').split(',')]
    .map((u) => (u || '').trim().replace(/\/$/, ''))
    .filter(Boolean);
  return [...new Set([...production, ...(isProduction ? [] : development), ...fromEnv])];
};

const buildOriginPatterns = () =>
  (process.env.CORS_ORIGIN_PATTERNS || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      try {
        return new RegExp(p);
      } catch (_) {
        console.warn(`[CORS] Ignoring invalid pattern in CORS_ORIGIN_PATTERNS: ${p}`);
        return null;
      }
    })
    .filter(Boolean);

const allowedOrigins = buildAllowedOrigins();
const originPatterns = buildOriginPatterns();
const isAllowedOrigin = (origin) => allowedOrigins.includes(origin) || originPatterns.some((re) => re.test(origin));

app.use(
  cors({
    origin: (origin, callback) => {
      // No Origin header: server-to-server calls, webhooks, curl, uptime monitors.
      if (!origin || isAllowedOrigin(origin)) return callback(null, true);
      return callback(new Error(`CORS: Origin '${origin}' is not allowed.`));
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Idempotency-Key'],
    maxAge: 600,
  })
);

app.buildAllowedOrigins = buildAllowedOrigins;
app.isAllowedOrigin = isAllowedOrigin;

// ─── Security & compression ──────────────────────────────────
app.use(helmetMiddleware);
app.use(compression());
app.use('/api', apiLimiter);

// ─── Body parsing ────────────────────────────────────────────
// The raw body is kept for webhook signature verification.
const keepRawBody = (req, res, buf) => {
  req.rawBody = buf;
};
// Admin product, category and banner forms upload images inline, so those write routes
// accept larger bodies. Everything else is limited to 1 MB.
const largeJson = express.json({ limit: process.env.ADMIN_UPLOAD_LIMIT || '15mb', verify: keepRawBody });
const largeBodyPaths = ['/api/products', '/api/categories', '/api/admin/banners', '/api/admin/settings'];
app.use(largeBodyPaths, (req, res, next) => (['POST', 'PATCH', 'PUT'].includes(req.method) ? largeJson(req, res, next) : next()));
// Enquiries may carry up to five reference images (each at most 2 MB after decoding).
const enquiryJson = express.json({ limit: '14mb' });
app.post('/api/enquiries', (req, res, next) => enquiryJson(req, res, next));
// Installation photos (one image of at most 2 MB per request).
const photoJson = express.json({ limit: '4mb' });
app.post(/^\/api\/admin\/enquiries\/[^/]+\/work\/photos$/, (req, res, next) => photoJson(req, res, next));
// Reviews may carry up to four customer photos (each at most 2 MB). New reviews are posted under
// /api/products (already large); edits go to /api/reviews/:id.
const reviewJson = express.json({ limit: '12mb' });
app.patch(/^\/api\/reviews\/[^/]+$/, (req, res, next) => reviewJson(req, res, next));
app.use(express.json({ limit: '1mb', verify: keepRawBody }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());

// ─── Health checks ───────────────────────────────────────────
const dbStatusMap = { 0: 'Disconnected', 1: 'Connected', 2: 'Connecting', 3: 'Disconnecting' };

app.get(['/', '/health'], (req, res) => {
  res.status(200).json({ success: true, message: 'Print-N-Gift API is running', status: 'healthy' });
});

// Public: only up/down. Detailed diagnostics require the HEALTH_CHECK_TOKEN header.
app.get('/api/health', (req, res) => {
  const dbState = mongoose.connection.readyState;
  const healthy = dbState === 1;
  const body = { success: healthy, status: healthy ? 'healthy' : 'degraded', timestamp: new Date().toISOString() };

  const token = process.env.HEALTH_CHECK_TOKEN;
  const provided = req.get('x-health-token');
  const authorized =
    token &&
    typeof provided === 'string' &&
    provided.length === token.length &&
    crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(token));

  if (authorized) {
    Object.assign(body, {
      environment: process.env.NODE_ENV || 'development',
      uptime: Math.floor(process.uptime()),
      database: { status: dbStatusMap[dbState] || 'Unknown', name: mongoose.connection.name || 'N/A' },
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    });
  }
  res.set('Cache-Control', 'no-store');
  res.status(healthy ? 200 : 503).json(body);
});

// ─── API routes ──────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/users', userRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/shipping', shippingRoutes);
app.use('/api/banners', bannerRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/enquiries', enquiryRoutes);
app.use('/api/billing', billingRoutes);

// ─── Errors ──────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
