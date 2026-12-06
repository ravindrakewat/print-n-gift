const mongoose = require('mongoose');
const { BillActivity } = require('../models');

/**
 * Activity history for customer accounts and bills. Logging never breaks the action it
 * describes: errors are written to the console and swallowed.
 */

const adminName = (admin) => (admin ? `${admin.firstName || ''} ${admin.lastName || ''}`.trim() || 'Admin' : '');

/**
 * Add one entry. `actor` is an admin user, the string 'CUSTOMER', or nothing (system).
 */
const logActivity = async ({ party = null, bill = null, payment = null, type, message = '', meta = {}, actor = null }) => {
  try {
    const by = actor === 'CUSTOMER' ? 'CUSTOMER' : actor ? 'ADMIN' : 'SYSTEM';
    await BillActivity.create({
      party,
      bill,
      payment,
      type,
      message: String(message).slice(0, 500),
      meta,
      by,
      byName: by === 'ADMIN' ? adminName(actor) : by === 'CUSTOMER' ? 'Customer' : 'System',
    });
  } catch (err) {
    console.error('[Billing] Could not save activity:', err.message);
  }
};

/**
 * Log that a customer opened a shared bill / statement / receipt, at most once every
 * 30 minutes for the same thing (refreshing the page should not flood the history).
 */
const logView = async ({ party, bill = null, payment = null, type, message, meta = {} }) => {
  try {
    const since = new Date(Date.now() - 30 * 60 * 1000);
    const recent = await BillActivity.exists({ type, party, bill, payment, createdAt: { $gte: since } });
    if (!recent) await logActivity({ party, bill, payment, type, message, meta, actor: 'CUSTOMER' });
  } catch (err) {
    console.error('[Billing] Could not save view:', err.message);
  }
};

const isId = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);

/** Newest-first history of a bill or a whole customer account. */
const listActivity = async (query = {}) => {
  const filter = {};
  if (isId(String(query.bill || ''))) filter.bill = new mongoose.Types.ObjectId(String(query.bill));
  else if (isId(String(query.party || ''))) filter.party = new mongoose.Types.ObjectId(String(query.party));
  else return [];
  const limit = Math.min(300, Math.max(1, Number.parseInt(query.limit, 10) || 100));
  return BillActivity.find(filter).select('-__v').sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
};

/** Share actions the admin screen reports (WhatsApp, link copied, reminder…). */
const SHARE_CHANNELS = ['WHATSAPP', 'LINK', 'REMINDER', 'STATEMENT', 'RECEIPT', 'PAY_LINK', 'PDF', 'PRINT'];

module.exports = { logActivity, logView, listActivity, SHARE_CHANNELS };
