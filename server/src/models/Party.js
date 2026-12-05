const mongoose = require('mongoose');

/**
 * A billing customer ("party" / khata account): who the shop sends bills to and collects
 * money from. One party can have many bills and payments; their balance is
 * openingBalance + bills − payments. A positive balance means the customer owes the shop.
 */
const partySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    firmName: { type: String, trim: true, default: '', maxlength: 120 },
    phone: { type: String, trim: true, default: '', index: true }, // 10-digit mobile
    email: { type: String, trim: true, lowercase: true, default: '', maxlength: 120 },
    gstin: { type: String, trim: true, uppercase: true, default: '' },
    addressLine1: { type: String, trim: true, default: '', maxlength: 200 },
    addressLine2: { type: String, trim: true, default: '', maxlength: 200 },
    city: { type: String, trim: true, default: '', maxlength: 80 },
    state: { type: String, trim: true, default: '', maxlength: 80 },
    stateCode: { type: String, trim: true, default: '' },
    pincode: { type: String, trim: true, default: '' },
    // Money owed before this system was used (negative = advance the customer has with us).
    openingBalance: { type: Number, default: 0 },
    openingBalanceDate: { type: Date, default: null },
    notes: { type: String, trim: true, default: '', maxlength: 1000 },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Secret for the customer's statement link (shared on WhatsApp, no login needed).
    shareToken: { type: String, required: true, unique: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

partySchema.index({ name: 1 });
partySchema.index({ firmName: 1 });

module.exports = mongoose.model('Party', partySchema);
