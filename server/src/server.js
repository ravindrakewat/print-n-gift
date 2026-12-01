const dotenv = require('dotenv');
dotenv.config();

const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');

// ─────────────────────────────────────────────────────────────
// Fast-fail configuration validation — must run before DB connect
// ─────────────────────────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.trim().length < 32) {
    console.error('[Security Fatal] Production startup blocked: JWT_SECRET must be set and at least 32 characters long.');
    process.exit(1);
  }
  // Orders are agreed through enquiries, so online payment is optional. Without keys the
  // store runs normally; only the legacy online-payment endpoints are unavailable.
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    console.warn('[Config] Razorpay keys are not set: online payment endpoints are disabled. Enquiries work normally.');
  } else if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    console.warn('[Security Warning] RAZORPAY_WEBHOOK_SECRET is not set: Razorpay webhooks will be rejected. Payments still confirm via checkout verification, but set it for reliability.');
  }
  if (!process.env.MONGO_URI) {
    console.error('[Config Fatal] Production startup blocked: MONGO_URI environment variable is required.');
    process.exit(1);
  }
}

const PORT = parseInt(process.env.PORT, 10) || 5000;

let server;
let expiryTimer;

// Cancel unpaid orders older than PENDING_ORDER_EXPIRY_MINUTES (default 60) every 10 minutes,
// releasing their coupon reservations. Late payments for them are refunded automatically.
const startOrderExpirySweeper = () => {
  const { expireStalePendingOrders } = require('./services/orderLifecycle');
  const run = () =>
    expireStalePendingOrders()
      .then((n) => n && console.log(`[Orders] Expired ${n} unpaid order(s).`))
      .catch((err) => console.error('[Orders] Expiry sweep failed:', err.message));
  expiryTimer = setInterval(run, 10 * 60 * 1000);
  expiryTimer.unref();
  run();
};

// ─────────────────────────────────────────────────────────────
// Graceful shutdown helper
// ─────────────────────────────────────────────────────────────
const gracefulShutdown = async (signal) => {
  console.log(`[Process] ${signal} received. Starting graceful shutdown...`);
  try {
    if (expiryTimer) clearInterval(expiryTimer);
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
      console.log('[Server] HTTP server closed.');
    }
    await disconnectDB();
    console.log('[Process] Shutdown complete.');
    process.exit(0);
  } catch (err) {
    console.error('[Process] Error during shutdown:', err.message);
    process.exit(1);
  }
};

// ─────────────────────────────────────────────────────────────
// Start server
// ─────────────────────────────────────────────────────────────
// Open the port straight away (on all interfaces) so hosts such as Render detect it while the
// database connects. Mongoose queues queries until the connection is ready; if it cannot
// connect, the process exits as before.
server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Server] Print-N-Gift API listening in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});

connectDB()
  .then(() => {
    startOrderExpirySweeper();
    console.log('[Server] Ready.');
  })
  .catch(() => {
    // db.js already logs the error; just ensure process exits
    process.exit(1);
  });

// ─────────────────────────────────────────────────────────────
// Signal handlers
// ─────────────────────────────────────────────────────────────
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// ─────────────────────────────────────────────────────────────
// Unhandled promise rejections — log without leaking sensitive data
// ─────────────────────────────────────────────────────────────
process.on('unhandledRejection', (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason);
  console.error('[Process Error] Unhandled Promise Rejection:', message);
  // In production, exit so the process manager can restart cleanly
  if (process.env.NODE_ENV === 'production') {
    gracefulShutdown('unhandledRejection');
  }
});

// ─────────────────────────────────────────────────────────────
// Uncaught synchronous exceptions
// ─────────────────────────────────────────────────────────────
process.on('uncaughtException', (err) => {
  console.error('[Process Error] Uncaught Exception:', err.message);
  gracefulShutdown('uncaughtException');
});
