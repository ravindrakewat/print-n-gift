const mongoose = require('mongoose');

/**
 * A Razorpay payment link for a bill (its balance) or for a customer account (any amount
 * towards what they owe). Made by the shop ("send payment link") or by the customer
 * pressing "Pay online" on a shared bill or statement. When it is paid a BillPayment is
 * recorded automatically.
 */
const billPayLinkSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['BILL', 'ACCOUNT'], required: true },
    party: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', required: true, index: true },
    bill: { type: mongoose.Schema.Types.ObjectId, ref: 'Bill', default: null, index: true },
    billNumber: { type: String, default: '' },
    amount: { type: Number, required: true, min: 1 },
    razorpayLinkId: { type: String, required: true, unique: true },
    referenceId: { type: String, default: '' },
    shortUrl: { type: String, default: '' },
    status: { type: String, enum: ['PENDING', 'PAID', 'EXPIRED', 'CANCELLED'], default: 'PENDING', index: true },
    expiresAt: { type: Date, default: null },
    source: { type: String, enum: ['ADMIN', 'CUSTOMER'], default: 'ADMIN' },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'BillPayment', default: null },
    paidAt: { type: Date, default: null },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BillPayLink', billPayLinkSchema);
