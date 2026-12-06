const mongoose = require('mongoose');

/**
 * History of everything that happened on a customer account or bill: bills made, edited
 * or cancelled, payments received or removed, links sent, opened and paid. Entries are
 * only ever added, never changed or deleted, so the history can be shown to a customer.
 */
const billActivitySchema = new mongoose.Schema(
  {
    party: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', default: null },
    bill: { type: mongoose.Schema.Types.ObjectId, ref: 'Bill', default: null },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'BillPayment', default: null },
    type: { type: String, required: true, maxlength: 40 },
    // English summary (for exports); the admin screen builds its text from type + meta.
    message: { type: String, default: '', maxlength: 500 },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    by: { type: String, enum: ['ADMIN', 'CUSTOMER', 'SYSTEM'], default: 'SYSTEM' },
    byName: { type: String, default: '', maxlength: 120 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

billActivitySchema.index({ party: 1, createdAt: -1 });
billActivitySchema.index({ bill: 1, createdAt: -1 });

module.exports = mongoose.model('BillActivity', billActivitySchema);
