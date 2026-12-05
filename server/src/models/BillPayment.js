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
  },
  { timestamps: true }
);

billPaymentSchema.index({ sourceEnquiryPayment: 1 }, { unique: true, sparse: true });
billPaymentSchema.index({ party: 1, date: 1 });

module.exports = mongoose.model('BillPayment', billPaymentSchema);
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
