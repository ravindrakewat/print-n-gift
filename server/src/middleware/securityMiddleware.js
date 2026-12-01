const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';
const intFromEnv = (name, fallback) => {
  const n = Number.parseInt(process.env[name], 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

const limitMessage = (message) => ({ success: false, message });

/**
 * General API limiter, per client IP. A single storefront page view makes several API
 * calls, so the production default allows ~600 requests per 15 minutes.
 * Payment and shipping webhooks are exempt: providers retry from a few IPs.
 */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: intFromEnv('RATE_LIMIT_MAX', isProduction ? 600 : 5000),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isTest || req.path.endsWith('/webhook'),
  message: limitMessage('Too many requests from this IP, please try again after 15 minutes'),
});

/**
 * Login / register / password reset. Only failed attempts count, so customers who sign in
 * successfully are never locked out, while password guessing is still throttled.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: intFromEnv('AUTH_RATE_LIMIT_MAX', isProduction ? 20 : 200),
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: () => isTest,
  message: limitMessage('Too many authentication attempts. Please try again after 15 minutes.'),
});

/** Public enquiry form: generous for real customers, but stops a script from flooding the inbox. */
const enquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: intFromEnv('ENQUIRY_RATE_LIMIT_MAX', isProduction ? 15 : 200),
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTest,
  message: limitMessage('You have sent several enquiries in a short time. Please try again later or contact us on WhatsApp.'),
});

const helmetMiddleware = helmet({
  // The API serves JSON and PDFs only; allow the storefront (another origin) to embed invoice PDFs.
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

module.exports = {
  helmetMiddleware,
  apiLimiter,
  authLimiter,
  enquiryLimiter,
};
