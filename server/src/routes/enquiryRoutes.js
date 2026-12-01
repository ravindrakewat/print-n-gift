const express = require('express');
const { createEnquiry, getMyEnquiries, getMyEnquiry, paymentCallback } = require('../controllers/enquiryController');
const { protect, optionalAuth } = require('../middleware/authMiddleware');
const { preventCache } = require('../middleware/cacheMiddleware');
const { enquiryLimiter } = require('../middleware/securityMiddleware');

const router = express.Router();
router.use(preventCache);

// Anyone can send an enquiry; signed-in customers get it linked to their account.
router.post('/', enquiryLimiter, optionalAuth, createEnquiry);

// Customer returns from Razorpay's payment page (verified by Razorpay's signature).
router.post('/payment-callback', enquiryLimiter, paymentCallback);

router.get('/mine', protect, getMyEnquiries);
router.get('/mine/:enquiryNumber', protect, getMyEnquiry);

module.exports = router;
