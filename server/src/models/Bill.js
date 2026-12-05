const mongoose = require('mongoose');

/**
 * A bill issued to a party: a GST tax invoice, or a bill without GST (bill of supply /
 * plain bill). Works for both gifting items (pieces) and hoarding boards (square feet).
 *
 * Bills are never deleted: a wrong bill is cancelled and keeps its number, as GST rules
 * require. amountPaid / balance / paymentStatus are kept up to date by billingService
 * whenever payments for the party change.
 */
const LINE_TYPES = Object.freeze(['PRODUCT', 'SQFT', 'CHARGE']);
const PAYMENT_STATUSES = Object.freeze(['UNPAID', 'PARTIAL', 'PAID']);

const lineSchema = new mongoose.Schema(
  {
    type: { type: String, enum: LINE_TYPES, default: 'PRODUCT' },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    description: { type: String, required: true, trim: true, maxlength: 300 },
    hsn: { type: String, trim: true, default: '', maxlength: 12 },
    // Square-feet lines: width × height (feet) × pieces = quantity in sq.ft.
    width: { type: Number, min: 0, default: null },
    height: { type: Number, min: 0, default: null },
    pieces: { type: Number, min: 0, default: null },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, trim: true, default: 'pcs', maxlength: 12 },
    rate: { type: Number, required: true, min: 0 },
    discount: { type: Number, min: 0, default: 0 }, // ₹ off this line
    gstRate: { type: Number, min: 0, max: 28, default: 0 },
    amount: { type: Number, required: true }, // quantity × rate − discount (as entered)
    taxableValue: { type: Number, required: true },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    total: { type: Number, required: true },
  },
  { _id: false }
);

const billSchema = new mongoose.Schema(
  {
    billNumber: { type: String, required: true, unique: true, trim: true },
    series: { type: String, enum: ['TAX', 'BILL'], required: true }, // separate numbering per series
    financialYear: { type: String, required: true }, // e.g. 26-27
    gst: { type: Boolean, default: false },
    priceMode: { type: String, enum: ['EXCLUSIVE', 'INCLUSIVE'], default: 'EXCLUSIVE' },
    billDate: { type: Date, required: true, index: true },
    dueDate: { type: Date, default: null },

    party: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', required: true, index: true },
    partySnapshot: {
      name: { type: String, default: '' },
      firmName: { type: String, default: '' },
      phone: { type: String, default: '' },
      email: { type: String, default: '' },
      gstin: { type: String, default: '' },
      address: { type: String, default: '' },
      state: { type: String, default: '' },
      stateCode: { type: String, default: '' },
    },
    seller: {
      name: { type: String, default: '' },
      address: { type: String, default: '' },
      gstin: { type: String, default: '' },
      state: { type: String, default: '' },
      stateCode: { type: String, default: '' },
      phone: { type: String, default: '' },
      email: { type: String, default: '' },
    },
    placeOfSupply: { type: String, default: '' },
    interState: { type: Boolean, default: false },

    enquiry: { type: mongoose.Schema.Types.ObjectId, ref: 'Enquiry', default: null, index: true },
    enquiryNumber: { type: String, default: '' },

    items: { type: [lineSchema], default: [] },
    subtotal: { type: Number, default: 0 }, // sum of line amounts (after line discounts)
    taxableValue: { type: Number, default: 0 },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    totalTax: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true, min: 0 },

    amountPaid: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'UNPAID', index: true },

    status: { type: String, enum: ['ISSUED', 'CANCELLED'], default: 'ISSUED', index: true },
    cancelReason: { type: String, trim: true, default: '', maxlength: 300 },
    cancelledAt: { type: Date, default: null },

    notes: { type: String, trim: true, default: '', maxlength: 1000 },
    terms: { type: String, trim: true, default: '', maxlength: 1500 },
    shareToken: { type: String, required: true, unique: true },
    createdBy: { type: String, trim: true, default: '' },
    updatedBy: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

billSchema.index({ party: 1, billDate: 1 });
billSchema.index({ status: 1, billDate: -1 });

module.exports = mongoose.model('Bill', billSchema);
module.exports.LINE_TYPES = LINE_TYPES;
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
