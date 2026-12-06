const express = require('express');
const rateLimit = require('express-rate-limit');
const c = require('../controllers/billingController');

/**
 * Public share links for bills and customer statements (sent on WhatsApp). The long random
 * token in the link is the only key, so requests are rate limited to stop guessing.
 */
const router = express.Router();

const linkLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, skip: () => process.env.NODE_ENV === 'test', message: { success: false, message: 'Too many requests. Please try again in a few minutes.' } });
router.use(linkLimiter);

router.get('/bills/:token', c.publicBill);
router.get('/bills/:token/pdf', c.publicBillPdf);
router.get('/bills/:token/upi.svg', c.publicBillQr);
router.get('/statements/:token', c.publicStatement);
router.get('/statements/:token/upi.svg', c.publicStatementQr);
router.get('/statements/:token/pdf', c.publicStatementPdf);
router.get('/receipts/:token', c.publicReceipt);
router.get('/receipts/:token/pdf', c.publicReceiptPdf);

// "Pay online": each press can create a Razorpay link, so it is limited more tightly.
const payLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false, skip: () => process.env.NODE_ENV === 'test', message: { success: false, message: 'Too many attempts. Please try again in a few minutes.' } });
router.post('/bills/:token/pay', payLimiter, c.publicPayBill);
router.post('/statements/:token/pay', payLimiter, c.publicPayAccount);
router.post('/pay/callback', c.publicPayCallback);

module.exports = router;
