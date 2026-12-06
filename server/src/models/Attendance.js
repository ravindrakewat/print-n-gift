const mongoose = require('mongoose');

/** One day's attendance for one worker. `date` is the start of that day in India. */
const STATUSES = Object.freeze(['PRESENT', 'ABSENT', 'HALF', 'LEAVE', 'HOLIDAY']);

const attendanceSchema = new mongoose.Schema(
  {
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    date: { type: Date, required: true },
    day: { type: String, required: true }, // 'YYYY-MM-DD' (IST), for quick month queries
    status: { type: String, enum: STATUSES, required: true },
    note: { type: String, trim: true, default: '', maxlength: 200 },
    markedBy: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

attendanceSchema.index({ staff: 1, day: 1 }, { unique: true });
attendanceSchema.index({ day: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
module.exports.STATUSES = STATUSES;
