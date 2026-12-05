const mongoose = require('mongoose');

/** Atomic sequence numbers (e.g. bill numbers per series and financial year). */
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.model('Counter', counterSchema);

/** Next number in a sequence: 1, 2, 3… (safe when two bills are saved at the same time). */
Counter.next = async (key) => {
  const doc = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return doc.seq;
};

module.exports = Counter;
