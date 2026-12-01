const ApiError = require('../utils/ApiError');

const notFound = (req, res, next) => {
  next(new ApiError(404, `Resource Not Found - ${req.originalUrl}`));
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // Never let a browser or CDN keep an error (public routes set cache headers up front).
  if (!res.headersSent) res.set('Cache-Control', 'no-store');
  const isProduction = process.env.NODE_ENV === 'production';
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal Server Error';
  let errors = Array.isArray(err.errors) ? err.errors : [];

  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for ${err.path || 'parameter'}.`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0] || 'field';
    message = `Duplicate value entered for ${field} field. Please use another value.`;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Validation failed';
    errors = Object.values(err.errors || {}).map((val) => val.message);
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON request body.';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request body is too large.';
  } else if (typeof message === 'string' && message.startsWith('CORS:')) {
    statusCode = 403;
  }

  if (statusCode >= 500) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.stack || err.message);
    if (isProduction) {
      message = 'Something went wrong on our side. Please try again.';
      errors = [];
    }
  }

  res.status(statusCode).json({
    success: false,
    message,
    errors: errors.length > 0 ? errors : undefined,
    data: err.data || undefined,
    stack: isProduction ? undefined : err.stack,
  });
};

module.exports = {
  notFound,
  errorHandler,
};
