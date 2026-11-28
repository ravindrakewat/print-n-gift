const express = require('express');
const { StoreSettings } = require('../models');
const { sendSuccess } = require('../utils/apiResponse');
const { isEmailEnabled } = require('../services/emailService');

const router = express.Router();

/**
 * Public, non-sensitive store settings for the storefront (shipping thresholds, contact
 * details), so the UI never hardcodes numbers the admin can change.
 */
router.get('/public', async (req, res, next) => {
  try {
    const s = (await StoreSettings.findOne().lean()) || {};
    const num = (v, fallback) => (typeof v === 'number' ? v : fallback);
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=120');
    return sendSuccess(res, 200, 'Store settings fetched', {
      storeName: s.storeName || 'Print-N-Gift',
      supportEmail: s.supportEmail || '',
      supportPhone: s.supportPhone || '',
      currency: s.currency || '₹',
      freeShippingThreshold: num(s.freeShippingThreshold, Number(process.env.FREE_SHIPPING_THRESHOLD) || 999),
      defaultShippingCharge: num(s.defaultShippingCharge, Number(process.env.DEFAULT_SHIPPING_CHARGE) || 50),
      codAvailable: s.codAvailable !== false,
      prepaidAvailable: s.prepaidAvailable !== false,
      minOrderValue: num(s.minOrderValue, 0),
      estimatedDispatchDays: num(s.estimatedDispatchDays, 1),
      estimatedDeliveryDays: num(s.estimatedDeliveryDays, 4),
      // Lets the storefront offer self-service password reset only when emails can be sent.
      passwordResetByEmail: isEmailEnabled(),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
