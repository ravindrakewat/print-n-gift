const crypto = require('crypto');
const { Enquiry } = require('../models');
const ApiError = require('../utils/ApiError');
const { hasRazorpayCredentials, getRazorpay, safeEqualHex } = require('./paymentService');
const { createNotification } = require('./notificationService');
const { sendMail } = require('./emailService');
const { BRAND, brandOf } = require('../utils/brand');

/**
 * Payments against an enquiry's agreed quote.
 *
 *  - Razorpay payment links: the team sends a link (full amount, an advance or the balance);
 *    the customer pays by UPI, card or net banking. The payment is confirmed by the Razorpay
 *    webhook, by the signed redirect when the customer returns to the store, or by the team
 *    refreshing the status. Each path is idempotent.
 *  - Manual payments: UPI / cash / bank transfers received directly and recorded by the team.
 *
 * The first payment moves an enquiry that is still being discussed to "Order confirmed".
 */

const PURPOSES = ['ADVANCE', 'BALANCE', 'FULL', 'OTHER'];
const MANUAL_METHODS = ['UPI', 'CASH', 'BANK', 'OTHER'];
const PURPOSE_LABEL = { ADVANCE: 'Advance payment', BALANCE: 'Balance payment', FULL: 'Full payment', OTHER: 'Payment' };
const PRE_CONFIRMATION = ['NEW', 'CONTACTED', 'DESIGNING', 'QUOTED'];
const MAX_AMOUNT = 10000000;

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const toPaise = (rupees) => Math.round(Number(rupees) * 100);

const parseAmount = (value) => {
  const amount = Math.round(Number(value));
  if (!Number.isFinite(amount) || amount < 1 || amount > MAX_AMOUNT) throw new ApiError(400, 'Enter an amount between ₹1 and ₹1,00,00,000.');
  return amount;
};

const findEnquiry = async (enquiryNumber) => {
  const e = await Enquiry.findOne({ enquiryNumber: String(enquiryNumber || '').toUpperCase() });
  if (!e) throw new ApiError(404, 'Enquiry not found');
  return e;
};

const adminName = (admin) => (admin ? `${admin.firstName || ''} ${admin.lastName || ''}`.trim() || 'Admin' : 'System');

const recomputePaid = (e) => {
  e.amountPaid = (e.payments || []).filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0);
};

/** Notify the customer that a payment was received (app notification + email when possible). */
const notifyPaid = async (e, payment) => {
  const balance = e.quotedAmount != null ? Math.max(0, e.quotedAmount - e.amountPaid) : null;
  const message = `We received ${inr(payment.amount)} for enquiry ${e.enquiryNumber}.${balance ? ` Balance due: ${inr(balance)}.` : ' Thank you!'}`;
  if (e.user) {
    await createNotification({
      user: e.user,
      title: 'Payment received',
      message,
      type: 'ENQUIRY_UPDATE',
      referenceId: `enquiry:${e.enquiryNumber}:payment:${payment._id}`,
    });
  }
  if (e.email) {
    sendMail({
      to: e.email,
      subject: `Payment received for ${e.enquiryNumber} — ${BRAND()}`,
      text: `Hi ${e.name},\n\n${message}\n\nWe'll keep you updated on WhatsApp.\n\n— Team ${BRAND()}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto"><p>Hi ${e.name.replace(/[<>&]/g, '')},</p><p>${message}</p><p style="color:#66716b">— Team ${BRAND()}</p></div>`,
    }).catch((err) => console.error('[Enquiry] Payment email failed:', err.message));
  }
};

/**
 * Mark a payment entry as paid (idempotent). Moves the enquiry to CONFIRMED if it was still
 * being discussed, logs the timeline and notifies the customer.
 */
const applyPaid = async (e, payment, { razorpayPaymentId = '', by = 'SYSTEM', byName = '' } = {}) => {
  if (payment.status === 'PAID') return false;
  payment.status = 'PAID';
  payment.paidAt = new Date();
  if (razorpayPaymentId) payment.razorpayPaymentId = razorpayPaymentId;
  recomputePaid(e);
  const notes = [`${PURPOSE_LABEL[payment.purpose] || 'Payment'} received: ${inr(payment.amount)}`];
  if (PRE_CONFIRMATION.includes(e.status)) {
    e.status = 'CONFIRMED';
    e.closedAt = null;
    notes.push('order confirmed');
  }
  e.timeline.push({ status: e.status, note: notes.join(' — '), visibleToCustomer: true, by, byName });
  await e.save();
  // Keep the bill for this order (if one was made) up to date.
  await require('./billingService')
    .onEnquiryPaymentReceived(e)
    .catch((err) => console.error('[Billing] Could not copy enquiry payment to its bill:', err.message));
  await notifyPaid(e, payment);
  return true;
};

/** Create a Razorpay payment link for an enquiry. */
const createPaymentLink = async (enquiryNumber, body = {}, admin) => {
  if (!hasRazorpayCredentials()) {
    throw new ApiError(503, 'Razorpay is not set up on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the server settings.');
  }
  const e = await findEnquiry(enquiryNumber);
  if (e.status === 'CANCELLED') throw new ApiError(400, 'This enquiry is closed. Reopen it before requesting a payment.');
  const amount = parseAmount(body.amount);
  const purpose = PURPOSES.includes(body.purpose) ? body.purpose : 'FULL';
  const days = Math.min(30, Math.max(1, Number.parseInt(body.expiresInDays, 10) || 7));
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  const referenceId = `${e.enquiryNumber}-P${(e.payments || []).length + 1}-${crypto.randomBytes(2).toString('hex')}`.slice(0, 40);
  const clientUrl = (process.env.CLIENT_URL || '').replace(/\/$/, '');
  const description = `${PURPOSE_LABEL[purpose]} — ${BRAND()} enquiry ${e.enquiryNumber}`.slice(0, 2048);

  let link;
  try {
    link = await getRazorpay().paymentLink.create({
      amount: toPaise(amount),
      currency: 'INR',
      accept_partial: false,
      description,
      reference_id: referenceId,
      expire_by: Math.floor(expiresAt.getTime() / 1000),
      customer: { name: e.name, contact: `+91${e.phone}`, ...(e.email ? { email: e.email } : {}) },
      notify: { sms: body.notifySms !== false, email: Boolean(e.email) && body.notifyEmail !== false },
      reminder_enable: true,
      notes: { enquiryNumber: e.enquiryNumber, purpose },
      ...(clientUrl ? { callback_url: `${clientUrl}/payment-status`, callback_method: 'get' } : {}),
    });
  } catch (err) {
    const reason = err?.error?.description || err?.message || 'Razorpay error';
    console.error('[Razorpay] payment link creation failed:', reason);
    if (err?.statusCode === 401 || /authentication failed/i.test(reason)) {
      throw new ApiError(
        502,
        'Razorpay rejected the API keys. Generate new keys in Razorpay Dashboard → Account & Settings → API Keys, put them in server/.env (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) and restart the server.'
      );
    }
    throw new ApiError(502, `Razorpay could not create the link: ${reason}`);
  }

  e.payments.push({
    purpose,
    amount,
    method: 'RAZORPAY_LINK',
    status: 'PENDING',
    razorpayLinkId: link.id,
    referenceId,
    shortUrl: link.short_url,
    expiresAt,
    note: typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '',
    createdBy: adminName(admin),
  });
  if (e.quotedAmount == null && purpose === 'FULL') e.quotedAmount = amount;
  e.timeline.push({
    status: e.status,
    note: `Payment link sent: ${PURPOSE_LABEL[purpose]} of ${inr(amount)}`,
    visibleToCustomer: true,
    by: 'ADMIN',
    byName: adminName(admin),
  });
  await e.save();

  if (e.user) {
    await createNotification({
      user: e.user,
      title: 'Payment link',
      message: `${PURPOSE_LABEL[purpose]} of ${inr(amount)} for enquiry ${e.enquiryNumber}. Tap “Pay now” in your enquiry to pay securely.`,
      type: 'ENQUIRY_UPDATE',
      referenceId: `enquiry:${e.enquiryNumber}:link:${link.id}`,
    });
  }
  return e;
};

/** Record a payment received outside Razorpay (UPI, cash, bank transfer). */
const recordManualPayment = async (enquiryNumber, body = {}, admin) => {
  const e = await findEnquiry(enquiryNumber);
  const amount = parseAmount(body.amount);
  const method = MANUAL_METHODS.includes(body.method) ? body.method : null;
  if (!method) throw new ApiError(400, 'Choose how the payment was received (UPI, cash, bank transfer or other).');
  const purpose = PURPOSES.includes(body.purpose) ? body.purpose : 'OTHER';
  e.payments.push({
    purpose,
    amount,
    method,
    status: 'PENDING',
    reference: typeof body.reference === 'string' ? body.reference.trim().slice(0, 120) : '',
    note: typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '',
    createdBy: adminName(admin),
  });
  const payment = e.payments[e.payments.length - 1];
  await applyPaid(e, payment, { by: 'ADMIN', byName: adminName(admin) });
  return e;
};

/** Cancel a pending payment link (e.g. wrong amount). */
const cancelPaymentLink = async (enquiryNumber, paymentId, admin) => {
  const e = await findEnquiry(enquiryNumber);
  const payment = e.payments.id(paymentId);
  if (!payment || payment.method !== 'RAZORPAY_LINK') throw new ApiError(404, 'Payment link not found');
  if (payment.status !== 'PENDING') throw new ApiError(400, `This link is already ${payment.status.toLowerCase()}.`);
  try {
    await getRazorpay().paymentLink.cancel(payment.razorpayLinkId);
  } catch (err) {
    // If Razorpay says it was paid in the meantime, record that instead of cancelling.
    const synced = await syncLink(e, payment);
    if (synced) return e;
    throw new ApiError(502, `Razorpay could not cancel the link: ${err?.error?.description || err.message}`);
  }
  payment.status = 'CANCELLED';
  e.timeline.push({ status: e.status, note: `Payment link of ${inr(payment.amount)} cancelled`, visibleToCustomer: false, by: 'ADMIN', byName: adminName(admin) });
  await e.save();
  return e;
};

/** Ask Razorpay for a link's current state and record payment/expiry. Returns true if changed. */
const syncLink = async (e, payment) => {
  if (payment.status !== 'PENDING' || !payment.razorpayLinkId || !hasRazorpayCredentials()) return false;
  let link;
  try {
    link = await getRazorpay().paymentLink.fetch(payment.razorpayLinkId);
  } catch (err) {
    console.error('[Razorpay] payment link fetch failed:', err?.error?.description || err.message);
    return false;
  }
  if (link.status === 'paid' && Number(link.amount_paid) >= toPaise(payment.amount)) {
    const paymentId = Array.isArray(link.payments) && link.payments[0] ? link.payments[0].payment_id : '';
    return applyPaid(e, payment, { razorpayPaymentId: paymentId });
  }
  if (link.status === 'expired' || link.status === 'cancelled') {
    payment.status = link.status === 'expired' ? 'EXPIRED' : 'CANCELLED';
    await e.save();
    return true;
  }
  return false;
};

/** Refresh every pending link on an enquiry (used when the webhook can't reach the server). */
const syncEnquiryPayments = async (enquiryNumber) => {
  const e = await findEnquiry(enquiryNumber);
  let changed = false;
  for (const p of e.payments.filter((x) => x.status === 'PENDING' && x.method === 'RAZORPAY_LINK').slice(0, 10)) {
    if (await syncLink(e, p)) changed = true;
  }
  return { enquiry: e, changed };
};

/**
 * Customer returned from Razorpay's payment page. Razorpay signs
 * "link_id|reference_id|status|payment_id" with the key secret; a valid signature plus a
 * confirming fetch from Razorpay marks the payment as paid straight away.
 */
const handlePaymentCallback = async (q = {}) => {
  const linkId = String(q.razorpay_payment_link_id || '');
  const referenceId = String(q.razorpay_payment_link_reference_id || '');
  const status = String(q.razorpay_payment_link_status || '');
  const paymentId = String(q.razorpay_payment_id || '');
  const signature = String(q.razorpay_signature || '');
  if (!linkId || !signature || !process.env.RAZORPAY_KEY_SECRET) throw new ApiError(400, 'Invalid payment response.');

  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${linkId}|${referenceId}|${status}|${paymentId}`).digest('hex');
  if (!safeEqualHex(expected, signature)) throw new ApiError(400, 'Payment response could not be verified.');

  const e = await Enquiry.findOne({ 'payments.razorpayLinkId': linkId });
  if (!e) throw new ApiError(404, 'Payment not found');
  const payment = e.payments.find((p) => p.razorpayLinkId === linkId);
  if (status === 'paid') await syncLink(e, payment);
  return {
    enquiryNumber: e.enquiryNumber,
    name: e.name.split(' ')[0],
    status: payment.status,
    amount: payment.amount,
    amountPaid: e.amountPaid,
    quotedAmount: e.quotedAmount,
  };
};

/** Razorpay webhook events for payment links (payment_link.paid / expired / cancelled). */
const handlePaymentLinkWebhook = async (eventType, payload) => {
  const link = payload?.payload?.payment_link?.entity;
  if (!link || !link.id) return { status: 'ignored' };
  const e = await Enquiry.findOne({ 'payments.razorpayLinkId': link.id });
  if (!e) return { status: 'unknown_link' };
  const payment = e.payments.find((p) => p.razorpayLinkId === link.id);

  if (eventType === 'payment_link.paid') {
    const paidPaise = Number(link.amount_paid ?? payload?.payload?.payment?.entity?.amount);
    if (paidPaise < toPaise(payment.amount)) return { status: 'amount_mismatch' };
    const changed = await applyPaid(e, payment, { razorpayPaymentId: payload?.payload?.payment?.entity?.id || '' });
    return { status: 'processed', outcome: changed ? 'PAID' : 'ALREADY_PAID' };
  }
  if ((eventType === 'payment_link.expired' || eventType === 'payment_link.cancelled') && payment.status === 'PENDING') {
    payment.status = eventType.endsWith('expired') ? 'EXPIRED' : 'CANCELLED';
    await e.save();
    return { status: 'processed', outcome: payment.status };
  }
  return { status: 'ignored' };
};

/* ─── Payment history & reports ────────────────────────── */

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Start of today in India (IST), as a UTC Date. */
const startOfTodayIST = (now = Date.now()) => new Date(Math.floor((now + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS);
const startOfMonthIST = (now = Date.now()) => {
  const ist = new Date(now + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_OFFSET_MS);
};
/** "YYYY-MM-DD" (an IST calendar day) → start of that day as a UTC Date, or null. */
const istDay = (value, endOfDay = false) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const start = Date.parse(`${value}T00:00:00Z`) - IST_OFFSET_MS;
  return Number.isNaN(start) ? null : new Date(endOfDay ? start + DAY_MS : start);
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One row per payment, with the date that matters (paid date, else created date). */
const paymentRowsPipeline = () => [
  { $match: { 'payments.0': { $exists: true } } },
  { $unwind: '$payments' },
  {
    $project: {
      _id: '$payments._id',
      enquiryNumber: 1,
      name: 1,
      phone: 1,
      quotedAmount: 1,
      amount: '$payments.amount',
      purpose: '$payments.purpose',
      method: '$payments.method',
      status: '$payments.status',
      reference: '$payments.reference',
      razorpayPaymentId: '$payments.razorpayPaymentId',
      shortUrl: '$payments.shortUrl',
      createdBy: '$payments.createdBy',
      createdAt: '$payments.createdAt',
      paidAt: '$payments.paidAt',
      date: { $ifNull: ['$payments.paidAt', '$payments.createdAt'] },
    },
  },
];

const buildRowFilter = (query = {}) => {
  const match = {};
  const status = ['PAID', 'PENDING', 'CANCELLED', 'EXPIRED'].includes(query.status) ? query.status : query.status === 'ALL' ? null : 'PAID';
  if (status) match.status = status;
  if (['RAZORPAY_LINK', 'UPI', 'CASH', 'BANK', 'OTHER'].includes(query.method)) match.method = query.method;
  const from = istDay(query.from);
  const to = istDay(query.to, true);
  if (from || to) match.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  if (typeof query.search === 'string' && query.search.trim()) {
    const re = new RegExp(escapeRegex(query.search.trim().slice(0, 60)), 'i');
    match.$or = [{ enquiryNumber: re }, { name: re }, { phone: re }, { reference: re }, { razorpayPaymentId: re }];
  }
  return match;
};

/** Paginated payment history across all enquiries, with totals for the current filter. */
const listPayments = async (query = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 25));
  const [result] = await Enquiry.aggregate([
    ...paymentRowsPipeline(),
    { $match: buildRowFilter(query) },
    { $sort: { date: -1 } },
    {
      $facet: {
        rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        count: [{ $count: 'n' }],
        totals: [{ $group: { _id: '$status', amount: { $sum: '$amount' }, count: { $sum: 1 } } }],
        byMethod: [{ $match: { status: 'PAID' } }, { $group: { _id: '$method', amount: { $sum: '$amount' }, count: { $sum: 1 } } }, { $sort: { amount: -1 } }],
      },
    },
  ]);
  const total = result.count[0]?.n || 0;
  return {
    rows: result.rows,
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
    totals: Object.fromEntries(result.totals.map((t) => [t._id, { amount: t.amount, count: t.count }])),
    byMethod: result.byMethod.map((m) => ({ method: m._id, amount: m.amount, count: m.count })),
  };
};

/** Headline numbers: money collected today / last 7 days / this month / all time, and links awaiting payment. */
const paymentSummary = async () => {
  const today = startOfTodayIST();
  const week = new Date(today.getTime() - 6 * DAY_MS);
  const month = startOfMonthIST();
  const sumIf = (from) => ({ $sum: { $cond: [{ $and: [{ $eq: ['$status', 'PAID'] }, { $gte: ['$paidAt', from] }] }, '$amount', 0] } });
  const countIf = (from) => ({ $sum: { $cond: [{ $and: [{ $eq: ['$status', 'PAID'] }, { $gte: ['$paidAt', from] }] }, 1, 0] } });
  const [s] = await Enquiry.aggregate([
    ...paymentRowsPipeline(),
    {
      $group: {
        _id: null,
        today: sumIf(today),
        todayCount: countIf(today),
        week: sumIf(week),
        month: sumIf(month),
        allTime: { $sum: { $cond: [{ $eq: ['$status', 'PAID'] }, '$amount', 0] } },
        pending: { $sum: { $cond: [{ $eq: ['$status', 'PENDING'] }, '$amount', 0] } },
        pendingCount: { $sum: { $cond: [{ $eq: ['$status', 'PENDING'] }, 1, 0] } },
      },
    },
  ]);
  return s ? { ...s, _id: undefined } : { today: 0, todayCount: 0, week: 0, month: 0, allTime: 0, pending: 0, pendingCount: 0 };
};

const METHOD_TEXT = { RAZORPAY_LINK: 'Razorpay link', UPI: 'UPI', CASH: 'Cash', BANK: 'Bank transfer', OTHER: 'Other' };
const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Guard against spreadsheet formula injection and escape quotes.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const istText = (d) => (d ? new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 16) : '');

/** CSV of payments matching the filter (max 5000 rows), for Excel / accounting. */
const exportPaymentsCsv = async (query = {}) => {
  const rows = await Enquiry.aggregate([...paymentRowsPipeline(), { $match: buildRowFilter(query) }, { $sort: { date: -1 } }, { $limit: 5000 }]);
  const header = ['Date (IST)', 'Enquiry', 'Customer', 'Phone', 'Amount (INR)', 'For', 'Method', 'Status', 'Razorpay payment ID', 'Reference', 'Recorded by'];
  const lines = rows.map((r) =>
    [istText(r.date), r.enquiryNumber, r.name, r.phone, r.amount, PURPOSE_LABEL[r.purpose] || r.purpose, METHOD_TEXT[r.method] || r.method, r.status, r.razorpayPaymentId, r.reference, r.createdBy]
      .map(csvCell)
      .join(',')
  );
  return `﻿${[header.join(','), ...lines].join('\r\n')}\r\n`;
};

module.exports = {
  listPayments,
  paymentSummary,
  exportPaymentsCsv,
  createPaymentLink,
  recordManualPayment,
  cancelPaymentLink,
  syncEnquiryPayments,
  handlePaymentCallback,
  handlePaymentLinkWebhook,
};
