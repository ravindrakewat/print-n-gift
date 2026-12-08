const express = require('express');
const { StoreSettings } = require('../models');
const { sendSuccess } = require('../utils/apiResponse');
const { isEmailEnabled } = require('../services/emailService');
const { BRAND, brandOf } = require('../utils/brand');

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
      storeName: brandOf(s.storeName),
      supportEmail: s.supportEmail || '',
      supportPhone: s.supportPhone || '',
      whatsappNumber: s.whatsappNumber || '',
      enquiryResponseHours: num(s.enquiryResponseHours, 24),
      metaPixelId: s.metaPixelId || '',
      // Shown on the contact and policy pages (the same details appear on invoices).
      legalBusinessName: brandOf(s.legalBusinessName || s.storeName),
      businessAddress: s.businessAddress
        ? ['addressLine1', 'addressLine2', 'city', 'state', 'pincode'].map((k) => s.businessAddress[k]).filter(Boolean).join(', ')
        : '',
      socialLinks: {
        instagram: s.socialLinks?.instagram || '',
        facebook: s.socialLinks?.facebook || '',
        youtube: s.socialLinks?.youtube || '',
        linkedin: s.socialLinks?.linkedin || '',
      },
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
