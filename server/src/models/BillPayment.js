const mongoose = require('mongoose');

/**
 * Money received from a party. It can be for one bill (`bill`), or "on account" for a
 * customer who settles up later: billingService then spreads it over their oldest unpaid
 * bills. `allocations` records where each payment went and is recalculated whenever the
 * party's bills or payments change. A wrong entry is voided, never deleted.
 */
const PAYMENT_METHODS = Object.freeze(['CASH', 'UPI', 'BANK', 'CHEQUE', 'CARD', 'RAZORPAY', 'OTHER']);

const billPaymentSchema = new mongoose.Schema(
  {
    party: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', required: true, index: true },
    bill: { type: mongoose.Schema.Types.ObjectId, ref: 'Bill', default: null, index: true },
    date: { type: Date, required: true, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    reference: { type: String, trim: true, default: '', maxlength: 120 },
    note: { type: String, trim: true, default: '', maxlength: 300 },
    allocations: {
      type: [
        {
          _id: false,
          bill: { type: mongoose.Schema.Types.ObjectId, ref: 'Bill' },
          billNumber: { type: String, default: '' },
          amount: { type: Number, default: 0 },
        },
      ],
      default: [],
    },
    unallocated: { type: Number, default: 0 }, // advance left over after paying all bills
    status: { type: String, enum: ['ACTIVE', 'VOID'], default: 'ACTIVE', index: true },
    voidReason: { type: String, trim: true, default: '', maxlength: 300 },
    // Set when the payment was copied from an enquiry (advance via payment link, UPI…).
    sourceEnquiryPayment: { type: String, default: undefined },
    createdBy: { type: String, trim: true, default: '' },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: String, trim: true, default: '' },
    // Receipt given to the customer: RCPT/26-27/0001, with a secret link to view it.
    receiptNumber: { type: String, default: undefined },
    receiptToken: { type: String, default: undefined },
    // Online payments: what Razorpay told us (shown on the receipt, used to match a payment).
    gateway: {
      type: {
        _id: false,
        provider: { type: String, default: 'RAZORPAY' },
        paymentId: { type: String },
        linkId: { type: String, default: '' },
        method: { type: String, default: '' }, // upi / card / netbanking / wallet
        vpa: { type: String, default: '' },
        bank: { type: String, default: '' },
        wallet: { type: String, default: '' },
        cardNetwork: { type: String, default: '' },
        cardLast4: { type: String, default: '' },
        email: { type: String, default: '' },
        contact: { type: String, default: '' },
        fee: { type: Number, default: 0 }, // Razorpay fee incl. GST, in rupees
        tax: { type: Number, default: 0 },
        paidAt: { type: Date, default: null },
      },
      default: undefined,
    },
    payLink: { type: mongoose.Schema.Types.ObjectId, ref: 'BillPayLink', default: null },
  },
  { timestamps: true }
);

billPaymentSchema.index({ sourceEnquiryPayment: 1 }, { unique: true, sparse: true });
billPaymentSchema.index({ party: 1, date: 1 });
billPaymentSchema.index({ receiptNumber: 1 }, { unique: true, sparse: true });
billPaymentSchema.index({ receiptToken: 1 }, { unique: true, sparse: true });
billPaymentSchema.index({ 'gateway.paymentId': 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('BillPayment', billPaymentSchema);
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
