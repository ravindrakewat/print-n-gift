const mongoose = require('mongoose');

/**
 * A customer's request for a customised product. Print-N-Gift does not take orders directly:
 * the customer describes what they want, the team contacts them, the design is finalised and
 * the price agreed, and then the work is produced. Each step is recorded in `timeline`.
 */

const ENQUIRY_STATUSES = Object.freeze([
  'NEW',
  'CONTACTED',
  'DESIGNING',
  'QUOTED',
  'CONFIRMED',
  'IN_PRODUCTION',
  'DISPATCHED',
  'COMPLETED',
  'CANCELLED',
]);

const CONTACT_METHODS = Object.freeze(['WHATSAPP', 'CALL', 'EMAIL']);

const enquiryItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, trim: true, default: '' },
    sku: { type: String, trim: true, default: '' },
    // Only http(s) URLs are copied here; inline images are served through /api/media.
    thumbnail: { type: String, trim: true, default: '' },
    listedPrice: { type: Number, min: 0, default: 0 },
    quantity: { type: Number, required: true, min: 1, max: 100000 },
    customization: { type: String, trim: true, default: '', maxlength: 1000 },
  },
  { _id: false }
);

const attachmentSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '' },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    // Base64 data URI. Excluded from list queries; only the detail view loads it.
    data: { type: String, required: true },
  },
  { _id: true }
);

const timelineSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ENQUIRY_STATUSES },
    note: { type: String, trim: true, default: '', maxlength: 2000 },
    visibleToCustomer: { type: Boolean, default: true },
    by: { type: String, enum: ['CUSTOMER', 'ADMIN', 'SYSTEM'], default: 'SYSTEM' },
    byName: { type: String, trim: true, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

/**
 * A payment against the agreed quote: a Razorpay payment link sent to the customer, or a
 * payment the team received directly (UPI, cash, bank transfer) and recorded by hand.
 */
const paymentSchema = new mongoose.Schema(
  {
    purpose: { type: String, enum: ['ADVANCE', 'BALANCE', 'FULL', 'OTHER'], default: 'FULL' },
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, enum: ['RAZORPAY_LINK', 'UPI', 'CASH', 'BANK', 'OTHER'], required: true },
    status: { type: String, enum: ['PENDING', 'PAID', 'CANCELLED', 'EXPIRED'], default: 'PENDING' },
    razorpayLinkId: { type: String, trim: true, default: '' },
    referenceId: { type: String, trim: true, default: '' },
    shortUrl: { type: String, trim: true, default: '' },
    razorpayPaymentId: { type: String, trim: true, default: '' },
    reference: { type: String, trim: true, default: '', maxlength: 120 }, // UPI ref / note for manual payments
    note: { type: String, trim: true, default: '', maxlength: 300 },
    expiresAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    createdBy: { type: String, trim: true, default: '' },
  },
  { _id: true, timestamps: true }
);

/** Printing / fabrication stages in the workshop. */
const PRODUCTION_STAGES = Object.freeze(['NOT_STARTED', 'WAITING', 'PRINTING', 'PRINTED', 'FITTING', 'READY']);
/** Installation at the customer's site (hoardings, boards). */
const INSTALL_STATUSES = Object.freeze(['NOT_NEEDED', 'TO_SCHEDULE', 'SCHEDULED', 'DONE']);

const enquirySchema = new mongoose.Schema(
  {
    enquiryNumber: { type: String, required: true, unique: true, uppercase: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },

    // Contact details (always captured, even for signed-in customers)
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true, default: '' },
    preferredContact: { type: String, enum: CONTACT_METHODS, default: 'WHATSAPP' },
    city: { type: String, trim: true, default: '', maxlength: 80 },
    pincode: { type: String, trim: true, default: '' },

    // What they want
    items: { type: [enquiryItemSchema], default: [] },
    message: { type: String, trim: true, default: '', maxlength: 2000 },
    requiredBy: { type: Date, default: null },
    budget: { type: String, trim: true, default: '', maxlength: 60 },
    attachments: { type: [attachmentSchema], default: [] },
    source: { type: String, enum: ['PRODUCT', 'CART', 'GENERAL', 'QUICK', 'WALK_IN', 'SIGNAGE'], default: 'GENERAL' },
    // Hoarding / board size and site, when the work is signage.
    signage: {
      material: { type: String, trim: true, default: '', maxlength: 80 },
      width: { type: Number, min: 0, default: null }, // feet
      height: { type: Number, min: 0, default: null }, // feet
      quantity: { type: Number, min: 0, default: null },
      sqft: { type: Number, min: 0, default: null }, // width × height × quantity
      needsInstallation: { type: Boolean, default: false },
      siteAddress: { type: String, trim: true, default: '', maxlength: 300 },
      mapLink: { type: String, trim: true, default: '', maxlength: 500 },
    },
    // Workshop and installation tracking.
    work: {
      stage: { type: String, enum: PRODUCTION_STAGES, default: 'NOT_STARTED' },
      stageAt: { type: Date, default: null },
      siteVisitDate: { type: Date, default: null },
      installStatus: { type: String, enum: INSTALL_STATUSES, default: 'NOT_NEEDED', index: true },
      installDate: { type: Date, default: null },
      installTime: { type: String, trim: true, default: '', maxlength: 40 },
      teamId: { type: String, trim: true, default: '' },
      teamName: { type: String, trim: true, default: '' },
      teamPhone: { type: String, trim: true, default: '' },
      // Workers given this job (designer, printer, fitters…).
      assignedStaff: {
        type: [{ _id: false, staff: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }, name: { type: String, trim: true, default: '' } }],
        default: [],
      },
      installNote: { type: String, trim: true, default: '', maxlength: 1000 },
      installedAt: { type: Date, default: null },
      // Photos of the finished installation (proof for the customer).
      photos: { type: [attachmentSchema], default: [] },
    },
    // Where the customer came from (ads, search, social), captured on their first visit.
    attribution: {
      utmSource: { type: String, trim: true, default: '' },
      utmMedium: { type: String, trim: true, default: '' },
      utmCampaign: { type: String, trim: true, default: '' },
      utmContent: { type: String, trim: true, default: '' },
      utmTerm: { type: String, trim: true, default: '' },
      fbclid: { type: String, trim: true, default: '' },
      gclid: { type: String, trim: true, default: '' },
      landingPage: { type: String, trim: true, default: '' },
      referrer: { type: String, trim: true, default: '' },
    },

    // Handling by the team
    status: { type: String, enum: ENQUIRY_STATUSES, default: 'NEW', index: true },
    quotedAmount: { type: Number, min: 0, default: null },
    payments: { type: [paymentSchema], default: [] },
    amountPaid: { type: Number, min: 0, default: 0 },
    internalNotes: { type: String, trim: true, default: '', maxlength: 5000 },
    timeline: { type: [timelineSchema], default: [] },
    lastContactedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

enquirySchema.index({ status: 1, createdAt: -1 });
enquirySchema.index({ user: 1, createdAt: -1 });
enquirySchema.index({ phone: 1 });
enquirySchema.index({ 'payments.razorpayLinkId': 1 }, { sparse: true });

const Enquiry = mongoose.model('Enquiry', enquirySchema);
Enquiry.STATUSES = ENQUIRY_STATUSES;
Enquiry.CONTACT_METHODS = CONTACT_METHODS;
Enquiry.PRODUCTION_STAGES = PRODUCTION_STAGES;
Enquiry.INSTALL_STATUSES = INSTALL_STATUSES;

module.exports = Enquiry;
