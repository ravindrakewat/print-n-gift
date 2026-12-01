const jwt = require('jsonwebtoken');
const crypto = require('crypto');

/**
 * Retrieve validated JWT Secret with strict production enforcement
 */
const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.trim().length > 0) {
    if (process.env.NODE_ENV === 'production' && secret.trim().length < 32) {
      throw new Error('[Security Fatal] Production JWT_SECRET must be at least 32 characters long.');
    }
    return secret.trim();
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('[Security Fatal] Production startup blocked: JWT_SECRET environment variable is missing.');
  }

  // Safe isolated fallback for local test/dev environments only
  return 'print_n_gift_dev_only_secret_not_for_production';
};

const generateAccessToken = (user) => {
  return jwt.sign(
    { id: user._id, role: user.role },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '15m' }
  );
};

const generateRefreshToken = () => {
  return crypto.randomBytes(40).toString('hex');
};

const hashToken = (token) => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

/**
 * Refresh-token cookie options.
 * - COOKIE_SAMESITE: 'lax' (default) works when the site and API share a registrable domain
 *   (yourdomain.in + api.yourdomain.in). Use 'none' only for a frontend on a different domain;
 *   that forces Secure.
 * - COOKIE_DOMAIN: optional, e.g. '.yourdomain.in'.
 */
const refreshCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const configured = (process.env.COOKIE_SAMESITE || '').toLowerCase();
  const sameSite = ['lax', 'strict', 'none'].includes(configured) ? configured : 'lax';
  const options = {
    httpOnly: true,
    secure: isProduction || sameSite === 'none',
    sameSite,
    path: '/api/auth',
  };
  if (process.env.COOKIE_DOMAIN) options.domain = process.env.COOKIE_DOMAIN;
  return options;
};

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const setRefreshCookie = (res, refreshToken) => {
  res.cookie('refreshToken', refreshToken, { ...refreshCookieOptions(), maxAge: REFRESH_TTL_MS });
};

const clearRefreshCookie = (res) => {
  res.cookie('refreshToken', '', { ...refreshCookieOptions(), expires: new Date(0) });
};

/**
 * CSRF guard for cookie-authenticated endpoints (refresh, logout). Browsers only send the
 * X-Requested-With header from same-origin code or after a CORS preflight that our origin
 * allowlist approved, so a third-party page can't trigger these requests.
 */
const requireXhrHeader = (req, res, next) => {
  if (req.get('x-requested-with') !== 'XMLHttpRequest') {
    return res.status(403).json({ success: false, message: 'Missing required request header.' });
  }
  next();
};

module.exports = {
  getJwtSecret,
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  setRefreshCookie,
  clearRefreshCookie,
  refreshCookieOptions,
  requireXhrHeader,
  REFRESH_TTL_MS,
};
