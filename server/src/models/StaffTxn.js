const mongoose = require('mongoose');

/**
 * Money between the shop and a worker (their salary account):
 *  SALARY     – salary earned for a month (when the owner finalises the month)  → shop owes more
 *  BONUS      – extra earned                                                     → shop owes more
 *  DEDUCTION  – fine / damage cut                                                → shop owes less
 *  ADVANCE    – money given in advance                                           → shop owes less
 *  PAYMENT    – salary paid out                                                  → shop owes less
 * Balance = SALARY + BONUS − DEDUCTION − ADVANCE − PAYMENT (positive = still to pay the worker).
 * Wrong entries are voided, never deleted.
 */
const TXN_TYPES = Object.freeze(['SALARY', 'BONUS', 'DEDUCTION', 'ADVANCE', 'PAYMENT']);

const staffTxnSchema = new mongoose.Schema(
  {
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
    type: { type: String, enum: TXN_TYPES, required: true },
    date: { type: Date, required: true },
    month: { type: String, default: '' }, // 'YYYY-MM' the entry belongs to
    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: ['', 'CASH', 'UPI', 'BANK', 'OTHER'], default: '' },
    note: { type: String, trim: true, default: '', maxlength: 300 },
    // For SALARY: how it was worked out (kept so the slip can be printed later).
    calc: { type: mongoose.Schema.Types.Mixed, default: undefined },
    status: { type: String, enum: ['ACTIVE', 'VOID'], default: 'ACTIVE', index: true },
    voidReason: { type: String, trim: true, default: '', maxlength: 300 },
    createdBy: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

staffTxnSchema.index({ staff: 1, date: 1 });
staffTxnSchema.index({ staff: 1, type: 1, month: 1 });

module.exports = mongoose.model('StaffTxn', staffTxnSchema);
module.exports.TXN_TYPES = TXN_TYPES;
