const mongoose = require('mongoose');

/**
 * A worker at the shop: designer, counter, printer, fitter… with pay details and,
 * optionally, a login to the admin panel (a User with role "staff").
 */
const staffSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, trim: true, default: '', index: true },
    staffRole: { type: String, required: true, default: 'OTHER' },
    designation: { type: String, trim: true, default: '', maxlength: 60 }, // shown name of the job, e.g. "Senior fitter"
    joinDate: { type: Date, default: null },
    leftDate: { type: Date, default: null },
    payType: { type: String, enum: ['MONTHLY', 'DAILY'], default: 'MONTHLY' },
    salary: { type: Number, min: 0, default: 0 }, // per month (MONTHLY) or per day (DAILY)
    address: { type: String, trim: true, default: '', maxlength: 300 },
    emergencyContact: { type: String, trim: true, default: '', maxlength: 100 },
    notes: { type: String, trim: true, default: '', maxlength: 1000 },
    // Admin panel login (optional).
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    permissions: { type: [String], default: [] },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

staffSchema.index({ name: 1 });

module.exports = mongoose.model('Staff', staffSchema);
