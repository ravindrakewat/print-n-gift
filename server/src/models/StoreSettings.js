const mongoose = require('mongoose');

const storeSettingsSchema = new mongoose.Schema(
  {
    storeName: { type: String, default: 'Print-N-Gift' },
    supportEmail: { type: String, default: '' },
    supportPhone: { type: String, default: '' },
    // Business WhatsApp number (digits, with country code, e.g. 919876543210). Shown as
    // "Chat on WhatsApp" across the store; customers' enquiries are followed up here.
    whatsappNumber: { type: String, default: '', trim: true },
    // Promise shown to customers after they send an enquiry, e.g. "within 24 hours".
    enquiryResponseHours: { type: Number, default: 24, min: 1, max: 168 },
    // Optional email that receives new-enquiry alerts (falls back to supportEmail).
    enquiryAlertEmail: { type: String, default: '', trim: true },
    // Meta (Facebook/Instagram) Pixel ID for ad tracking: digits only, empty disables it.
    metaPixelId: { type: String, default: '', trim: true },
    // Social profiles shown in the footer (full https:// links; empty hides the icon).
    socialLinks: {
      instagram: { type: String, default: '', trim: true },
      facebook: { type: String, default: '', trim: true },
      youtube: { type: String, default: '', trim: true },
      linkedin: { type: String, default: '', trim: true },
    },
    // Installation teams (hoardings, boards). Jobs are assigned to a team and the job card is
    // sent to the team leader on WhatsApp.
    teams: [
      {
        name: { type: String, required: true, trim: true, maxlength: 60 },
        leaderName: { type: String, trim: true, default: '', maxlength: 80 },
        leaderPhone: { type: String, trim: true, default: '' },
        members: { type: String, trim: true, default: '', maxlength: 300 },
        isActive: { type: Boolean, default: true },
      },
    ],
    currency: { type: String, default: '₹' },

    // Shipping Configuration
    freeShippingThreshold: { type: Number, default: 999, min: 0 },
    defaultShippingCharge: { type: Number, default: 50, min: 0 },
    codAvailable: { type: Boolean, default: true },
    prepaidAvailable: { type: Boolean, default: true },
    minOrderValue: { type: Number, default: 0, min: 0 },
    maxOrderValue: { type: Number, default: 100000, min: 0 },
    estimatedDispatchDays: { type: Number, default: 1, min: 0 },
    estimatedDeliveryDays: { type: Number, default: 4, min: 0 },
    shippingActive: { type: Boolean, default: true },
    serviceablePincodes: [{ type: String, trim: true }], // empty means all valid Indian pincodes
    excludedPincodes: [{ type: String, trim: true }],
    shippingZones: [
      {
        zoneName: { type: String, required: true, trim: true },
        pincodes: [{ type: String, trim: true }],
        shippingCharge: { type: Number, default: 50, min: 0 },
        freeShippingThreshold: { type: Number, default: 999, min: 0 },
        estimatedDays: { type: Number, default: 4, min: 0 },
        codAvailable: { type: Boolean, default: true },
        isActive: { type: Boolean, default: true },
      },
    ],

    // GST & Tax Configuration
    taxRate: { type: Number, default: 0.00, min: 0 },
    legalBusinessName: { type: String, default: 'Print-N-Gift', trim: true },
    businessAddress: {
      addressLine1: { type: String, default: '', trim: true },
      addressLine2: { type: String, default: '', trim: true },
      city: { type: String, default: '', trim: true },
      state: { type: String, default: '', trim: true },
      stateCode: { type: String, default: '27', trim: true },
      pincode: { type: String, default: '', trim: true },
      country: { type: String, default: 'India', trim: true },
    },
    gstin: { type: String, default: '', trim: true, uppercase: true },
    stateCode: { type: String, default: '27', trim: true },
    stateName: { type: String, default: 'Maharashtra', trim: true },
    invoicePrefix: { type: String, default: 'INV', trim: true, uppercase: true },
    invoiceContactPhone: { type: String, default: '', trim: true },
    invoiceContactEmail: { type: String, default: '', trim: true },
    pricesIncludeTax: { type: Boolean, default: true },

    // Bills (admin billing): payment details printed on every bill, numbering and defaults.
    billing: {
      upiId: { type: String, trim: true, default: '' },
      bankName: { type: String, trim: true, default: '' },
      accountName: { type: String, trim: true, default: '' },
      accountNumber: { type: String, trim: true, default: '' },
      ifsc: { type: String, trim: true, uppercase: true, default: '' },
      branch: { type: String, trim: true, default: '' },
      taxPrefix: { type: String, trim: true, uppercase: true, default: 'PNG' },
      billPrefix: { type: String, trim: true, uppercase: true, default: 'PNGB' },
      defaultGstRate: { type: Number, min: 0, max: 28, default: 18 },
      // Show "Pay online" (Razorpay) on shared bills and statements.
      onlinePay: { type: Boolean, default: true },
      terms: {
        type: String,
        trim: true,
        default: 'Goods once sold will not be taken back. Please check the design and spelling before approval. Subject to Indore jurisdiction.',
      },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StoreSettings', storeSettingsSchema);

