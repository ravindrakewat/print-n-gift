const crypto = require('crypto');
const { Bill, BillPayment, BillPayLink, Party } = require('../models');
const ApiError = require('../utils/ApiError');
const billing = require('./billingService');
const { logActivity } = require('./billingActivity');
const { hasRazorpayCredentials, getRazorpay, safeEqualHex } = require('./paymentService');
const { sendMail } = require('./emailService');
const { BRAND, brandOf } = require('../utils/brand');

/**
 * Online payments for bills and customer accounts through Razorpay payment links.
 *
 *  - The shop sends a link ("Send payment link") for a bill's balance or any amount on the
 *    account; or the customer presses "Pay online" on a shared bill / statement.
 *  - Payment is confirmed by the Razorpay webhook, by the signed redirect back to the bill
 *    page, or by the shop pressing "Check status". All three are safe to repeat: one
 *    Razorpay payment is only ever recorded once (unique gateway.paymentId).
 *  - The payment is saved as a BillPayment (method RAZORPAY) with a receipt number, the UPI
 *    ID / card / bank used and Razorpay's fee, and appears in the customer's account.
 */

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const toPaise = (rupees) => Math.round(Number(rupees) * 100);
const MAX_PENDING_PER_PARTY = 20;

const requireRazorpay = () => {
  if (!hasRazorpayCredentials()) throw new ApiError(503, 'Online payment is not set up. Add the Razorpay keys on the server.');
};

const clientUrl = () => (process.env.CLIENT_URL || '').replace(/\/$/, '');

const accountBalance = async (partyId) => {
  const party = await Party.findById(partyId).lean();
  const t = (await billing.totalsByParty([partyId])).get(String(partyId)) || { billed: 0, paid: 0 };
  return r2((party?.openingBalance || 0) + t.billed - t.paid);
};

const parseAmount = (value, max) => {
  const n = r2(Number(value));
  if (!Number.isFinite(n) || n < 1) throw new ApiError(400, 'Enter an amount of at least ₹1.');
  if (n > 1000000 * 10) throw new ApiError(400, 'That amount is too large for one online payment.');
  if (max != null && n > max + 0.001) throw new ApiError(400, `The amount cannot be more than ₹${max.toLocaleString('en-IN')} due.`);
  return n;
};

/**
 * Make (or reuse) a payment link.
 * @param {object} opts { bill | party, amount?, source: 'ADMIN' | 'CUSTOMER', admin?, expiresInDays?, notifySms? }
 */
const createPayLink = async ({ billId = null, partyId = null, amount, source = 'ADMIN', admin = null, expiresInDays, notifySms = false }) => {
  requireRazorpay();
  let bill = null;
  let party;
  if (billId) {
    bill = await billing.findBill(billId);
    if (bill.status === 'CANCELLED') throw new ApiError(400, 'This bill is cancelled.');
    if (!(bill.balance >= 1)) throw new ApiError(400, 'Nothing is due on this bill.');
    party = await billing.findParty(bill.party);
  } else {
    party = await billing.findParty(partyId);
  }
  const due = bill ? bill.balance : await accountBalance(party._id);
  if (!bill && !(due >= 1)) throw new ApiError(400, 'Nothing is due on this account.');
  // Customers always pay the bill balance; on a statement they may pay part of what is due.
  const value = amount === undefined || amount === null || amount === '' ? due : parseAmount(amount, source === 'CUSTOMER' || bill ? due : null);
  const finalAmount = r2(value);
  if (finalAmount < 1) throw new ApiError(400, 'Enter an amount of at least ₹1.');

  // Reuse an unpaid link for the same thing and amount that is still valid for a while.
  const soon = new Date(Date.now() + 60 * 60 * 1000);
  const existing = await BillPayLink.findOne({ kind: bill ? 'BILL' : 'ACCOUNT', party: party._id, bill: bill?._id || null, amount: finalAmount, status: 'PENDING', expiresAt: { $gt: soon } }).sort({ createdAt: -1 });
  if (existing && (source === 'CUSTOMER' || !notifySms)) return { link: existing.toObject(), reused: true };

  const pending = await BillPayLink.countDocuments({ party: party._id, status: 'PENDING', expiresAt: { $gt: new Date() } });
  if (pending >= MAX_PENDING_PER_PARTY) throw new ApiError(429, 'Too many unpaid payment links for this customer. Cancel some of the old ones first.');

  const days = source === 'CUSTOMER' ? 2 : Math.min(60, Math.max(1, Number.parseInt(expiresInDays, 10) || 15));
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const settings = await billing.loadSettings();
  const shop = billing.sellerFrom(settings).name;
  const who = party.firmName || party.name;
  const description = (bill ? `Bill ${bill.billNumber} — ${shop}` : `Payment on account — ${who} — ${shop}`).slice(0, 2048);
  const referenceId = `${bill ? 'B' : 'A'}${String((bill || party)._id).slice(-8)}-${crypto.randomBytes(3).toString('hex')}`;
  const back = clientUrl() ? `${clientUrl()}${bill ? `/bill/${bill.shareToken}` : `/statement/${party.shareToken}`}` : '';

  let link;
  try {
    link = await getRazorpay().paymentLink.create({
      amount: toPaise(finalAmount),
      currency: 'INR',
      accept_partial: false,
      description,
      reference_id: referenceId,
      expire_by: Math.floor(expiresAt.getTime() / 1000),
      customer: { name: who.slice(0, 100), ...(party.phone ? { contact: `+91${party.phone}` } : {}), ...(party.email ? { email: party.email } : {}) },
      notify: { sms: Boolean(notifySms && party.phone), email: Boolean(notifySms && party.email) },
      reminder_enable: Boolean(notifySms),
      notes: { kind: bill ? 'bill' : 'account', partyId: String(party._id), ...(bill ? { billId: String(bill._id), billNumber: bill.billNumber } : {}) },
      ...(back ? { callback_url: back, callback_method: 'get' } : {}),
    });
  } catch (err) {
    const reason = err?.error?.description || err?.message || 'Razorpay error';
    console.error('[Razorpay] bill payment link failed:', reason);
    if (err?.statusCode === 401 || /authentication failed/i.test(reason)) throw new ApiError(502, 'Razorpay rejected the API keys. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.');
    throw new ApiError(502, `Razorpay could not make the payment link: ${reason}`);
  }

  const saved = await BillPayLink.create({
    kind: bill ? 'BILL' : 'ACCOUNT',
    party: party._id,
    bill: bill?._id || null,
    billNumber: bill?.billNumber || '',
    amount: finalAmount,
    razorpayLinkId: link.id,
    referenceId,
    shortUrl: link.short_url,
    expiresAt,
    source,
    createdBy: source === 'CUSTOMER' ? 'Customer' : admin ? `${admin.firstName || ''} ${admin.lastName || ''}`.trim() || 'Admin' : 'System',
  });
  await logActivity({
    party: party._id,
    bill: bill?._id || null,
    type: source === 'CUSTOMER' ? 'PAY_STARTED' : 'LINK_CREATED',
    message:
      source === 'CUSTOMER'
        ? `Customer started an online payment of ${billing.inr(finalAmount)}${bill ? ` for ${bill.billNumber}` : ''}`
        : `Payment link for ${billing.inr(finalAmount)}${bill ? ` (${bill.billNumber})` : ' on account'} made${notifySms ? ' and sent by SMS' : ''}`,
    meta: { amount: finalAmount, billNumber: bill?.billNumber || '', url: link.short_url, sms: Boolean(notifySms), expiresAt },
    actor: source === 'CUSTOMER' ? 'CUSTOMER' : admin,
  });
  return { link: saved.toObject(), reused: false };
};

/** Details of a Razorpay payment for the receipt (method, UPI ID / card, fee). */
const gatewayDetails = async (entity, linkId) => {
  let p = entity || {};
  if (p.id && (!p.method || p.fee === undefined)) {
    try {
      const fetched = await getRazorpay().payments?.fetch?.(p.id);
      if (fetched) p = { ...p, ...fetched };
    } catch (_) {
      /* keep what we have */
    }
  }
  return {
    provider: 'RAZORPAY',
    paymentId: p.id,
    linkId: linkId || '',
    method: String(p.method || '').slice(0, 30),
    vpa: String(p.vpa || p.upi?.vpa || '').slice(0, 100),
    bank: String(p.bank || '').slice(0, 40),
    wallet: String(p.wallet || '').slice(0, 40),
    cardNetwork: String(p.card?.network || '').slice(0, 30),
    cardLast4: String(p.card?.last4 || '').slice(0, 4),
    email: String(p.email || '').slice(0, 120),
    contact: String(p.contact || '').slice(0, 20),
    fee: r2(Number(p.fee || 0) / 100),
    tax: r2(Number(p.tax || 0) / 100),
    paidAt: p.created_at ? new Date(p.created_at * 1000) : new Date(),
  };
};

const VIA = { upi: 'UPI', card: 'card', netbanking: 'net banking', wallet: 'wallet' };

/** Email the customer their receipt link (when we have an email address). */
const emailReceipt = (party, payment) => {
  if (!party?.email || !clientUrl()) return;
  const url = `${clientUrl()}/receipt/${payment.receiptToken}`;
  const amount = billing.inr(payment.amount);
  sendMail({
    to: party.email,
    subject: `Payment received: ${amount} — receipt ${payment.receiptNumber}`,
    text: `Hi ${party.name},\n\nWe received your payment of ${amount}. Thank you!\n\nReceipt ${payment.receiptNumber}: ${url}\n\n— Team ${BRAND()}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto"><p>Hi ${String(party.name).replace(/[<>&]/g, '')},</p><p>We received your payment of <strong>${amount}</strong>. Thank you!</p><p><a href="${url}">View receipt ${payment.receiptNumber}</a></p><p style="color:#66716b">— Team ${BRAND()}</p></div>`,
  }).catch((err) => console.error('[Billing] Receipt email failed:', err.message));
};

/**
 * Record a paid link as a payment (idempotent). `entity` is the Razorpay payment object
 * when we have it (webhook), otherwise only its id.
 */
const recordLinkPaid = async (linkDoc, { paymentEntity = {}, amountPaidPaise }) => {
  const paymentId = paymentEntity.id;
  if (!paymentId) return { outcome: 'NO_PAYMENT_ID' };
  if (await BillPayment.exists({ 'gateway.paymentId': paymentId })) {
    await BillPayLink.updateOne({ _id: linkDoc._id, status: { $ne: 'PAID' } }, { $set: { status: 'PAID', paidAt: new Date() } });
    return { outcome: 'ALREADY_RECORDED' };
  }
  const amount = r2((Number(amountPaidPaise) || toPaise(linkDoc.amount)) / 100);
  const gateway = await gatewayDetails(paymentEntity, linkDoc.razorpayLinkId);
  let bill = linkDoc.bill ? await Bill.findById(linkDoc.bill).lean() : null;
  if (bill && bill.status === 'CANCELLED') bill = null; // goes on the account instead
  const via = [VIA[gateway.method] || gateway.method, gateway.vpa || (gateway.cardLast4 ? `•••• ${gateway.cardLast4}` : '') || gateway.bank || gateway.wallet].filter(Boolean).join(' · ');

  let payment;
  try {
    payment = await billing.createPaymentRecord({
      party: linkDoc.party,
      bill: bill?._id || null,
      date: billing.startOfToday(),
      amount,
      method: 'RAZORPAY',
      reference: paymentId,
      note: `Paid online${via ? ` (${via})` : ''}`.slice(0, 300),
      gateway,
      payLink: linkDoc._id,
      createdBy: 'Online payment',
    });
  } catch (err) {
    if (err.code === 11000) return { outcome: 'ALREADY_RECORDED' };
    throw err;
  }
  await BillPayLink.updateOne({ _id: linkDoc._id }, { $set: { status: 'PAID', paidAt: new Date(), payment: payment._id } });
  await billing.reconcileParty(linkDoc.party);
  const saved = await BillPayment.findById(payment._id).lean();
  await logActivity({
    party: linkDoc.party,
    bill: bill?._id || saved.allocations[0]?.bill || null,
    payment: payment._id,
    type: 'PAYMENT_ONLINE',
    message: `${billing.inr(amount)} paid online${via ? ` by ${via}` : ''}${saved.allocations.length ? ` for ${saved.allocations.map((a) => a.billNumber).join(', ')}` : ''} — Razorpay ${paymentId}, receipt ${saved.receiptNumber}`,
    meta: { amount, method: 'RAZORPAY', gatewayMethod: gateway.method, vpa: gateway.vpa, cardLast4: gateway.cardLast4, bank: gateway.bank, paymentId, fee: gateway.fee, receiptNumber: saved.receiptNumber, bills: saved.allocations.map((a) => a.billNumber) },
  });
  emailReceipt(await Party.findById(linkDoc.party).lean(), saved);
  return { outcome: 'PAID', payment: saved };
};

/** Ask Razorpay about a link and record a payment / expiry. Returns the outcome. */
const syncLink = async (linkDoc) => {
  if (linkDoc.status !== 'PENDING' || !hasRazorpayCredentials()) return { outcome: 'UNCHANGED' };
  let link;
  try {
    link = await getRazorpay().paymentLink.fetch(linkDoc.razorpayLinkId);
  } catch (err) {
    console.error('[Razorpay] bill link fetch failed:', err?.error?.description || err.message);
    return { outcome: 'ERROR' };
  }
  if (link.status === 'paid' || Number(link.amount_paid) >= toPaise(linkDoc.amount)) {
    const first = Array.isArray(link.payments) && link.payments[0] ? link.payments[0] : null;
    if (first?.payment_id) return recordLinkPaid(linkDoc, { paymentEntity: { id: first.payment_id, ...(first.method ? { method: first.method } : {}) }, amountPaidPaise: link.amount_paid });
  }
  if (link.status === 'expired' || link.status === 'cancelled') {
    const status = link.status === 'expired' ? 'EXPIRED' : 'CANCELLED';
    await BillPayLink.updateOne({ _id: linkDoc._id, status: 'PENDING' }, { $set: { status } });
    return { outcome: status };
  }
  return { outcome: 'UNCHANGED' };
};

/** Check every unpaid link of a bill or an account (button "Check payment status"). */
const syncPending = async ({ billId = null, partyId = null } = {}) => {
  const filter = { status: 'PENDING' };
  if (billId) filter.bill = billId;
  else if (partyId) filter.party = partyId;
  else return { checked: 0, paid: 0 };
  const links = await BillPayLink.find(filter).sort({ createdAt: -1 }).limit(10);
  let paid = 0;
  for (const l of links) {
    const r = await syncLink(l);
    if (r.outcome === 'PAID') paid += 1;
  }
  return { checked: links.length, paid };
};

const cancelPayLink = async (id, admin) => {
  const link = /^[a-f0-9]{24}$/i.test(String(id)) ? await BillPayLink.findById(id) : null;
  if (!link) throw new ApiError(404, 'Payment link not found.');
  if (link.status !== 'PENDING') throw new ApiError(400, `This link is already ${link.status.toLowerCase()}.`);
  try {
    await getRazorpay().paymentLink.cancel(link.razorpayLinkId);
  } catch (err) {
    const r = await syncLink(link);
    if (r.outcome === 'PAID') throw new ApiError(409, 'This link was just paid, so it was recorded instead of cancelled.');
    if (r.outcome !== 'EXPIRED' && r.outcome !== 'CANCELLED') throw new ApiError(502, `Razorpay could not cancel the link: ${err?.error?.description || err.message}`);
  }
  await BillPayLink.updateOne({ _id: link._id, status: 'PENDING' }, { $set: { status: 'CANCELLED' } });
  await logActivity({ party: link.party, bill: link.bill, type: 'LINK_CANCELLED', message: `Payment link for ${billing.inr(link.amount)} cancelled`, meta: { amount: link.amount, billNumber: link.billNumber }, actor: admin });
  return BillPayLink.findById(link._id).lean();
};

/**
 * The customer came back from Razorpay. Razorpay signs
 * "link_id|reference_id|status|payment_id" with the key secret.
 */
const handleCallback = async (q = {}) => {
  const linkId = String(q.razorpay_payment_link_id || '');
  const referenceId = String(q.razorpay_payment_link_reference_id || '');
  const status = String(q.razorpay_payment_link_status || '');
  const paymentId = String(q.razorpay_payment_id || '');
  const signature = String(q.razorpay_signature || '');
  if (!linkId || !signature || !process.env.RAZORPAY_KEY_SECRET) throw new ApiError(400, 'Invalid payment response.');
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${linkId}|${referenceId}|${status}|${paymentId}`).digest('hex');
  if (!safeEqualHex(expected, signature)) throw new ApiError(400, 'Payment response could not be verified.');
  const link = await BillPayLink.findOne({ razorpayLinkId: linkId });
  if (!link) throw new ApiError(404, 'Payment not found.');
  if (status === 'paid') await syncLink(link);
  const fresh = await BillPayLink.findById(link._id).populate('payment', 'receiptNumber receiptToken amount').lean();
  return { status: fresh.status, amount: fresh.amount, receiptNumber: fresh.payment?.receiptNumber || '', receiptToken: fresh.payment?.receiptToken || '' };
};

/** Razorpay webhook for links made here. Returns null when the link is not a bill link. */
const handleWebhook = async (eventType, payload) => {
  const entity = payload?.payload?.payment_link?.entity;
  if (!entity?.id) return null;
  const link = await BillPayLink.findOne({ razorpayLinkId: entity.id });
  if (!link) return null;
  if (eventType === 'payment_link.paid') {
    const paymentEntity = payload?.payload?.payment?.entity || {};
    const paidPaise = Number(entity.amount_paid ?? paymentEntity.amount);
    if (!(paidPaise >= toPaise(link.amount)) || (paymentEntity.currency && paymentEntity.currency !== 'INR')) return { status: 'amount_mismatch' };
    const r = await recordLinkPaid(link, { paymentEntity, amountPaidPaise: paidPaise });
    return { status: 'processed', outcome: r.outcome };
  }
  if ((eventType === 'payment_link.expired' || eventType === 'payment_link.cancelled') && link.status === 'PENDING') {
    const status = eventType.endsWith('expired') ? 'EXPIRED' : 'CANCELLED';
    await BillPayLink.updateOne({ _id: link._id, status: 'PENDING' }, { $set: { status } });
    if (status === 'EXPIRED') await logActivity({ party: link.party, bill: link.bill, type: 'LINK_EXPIRED', message: `Payment link for ${billing.inr(link.amount)} expired unpaid`, meta: { amount: link.amount, billNumber: link.billNumber } });
    return { status: 'processed', outcome: status };
  }
  return { status: 'ignored' };
};

/* Customer-facing: "Pay online" on a shared bill or statement. */

const payBillOnline = async (token) => {
  const bill = billing.tokenOk(token) ? await Bill.findOne({ shareToken: token }).select('_id status balance').lean() : null;
  if (!bill) throw new ApiError(404, 'This bill link is not valid.');
  if (!billing.onlinePayEnabled(await billing.loadSettings())) throw new ApiError(400, 'Online payment is not available. Please pay by UPI or bank transfer.');
  const { link } = await createPayLink({ billId: bill._id, source: 'CUSTOMER' });
  return { url: link.shortUrl, amount: link.amount };
};

const payAccountOnline = async (token, amount) => {
  const party = billing.tokenOk(token) ? await Party.findOne({ shareToken: token, isActive: true }).select('_id').lean() : null;
  if (!party) throw new ApiError(404, 'This statement link is not valid.');
  if (!billing.onlinePayEnabled(await billing.loadSettings())) throw new ApiError(400, 'Online payment is not available. Please pay by UPI or bank transfer.');
  const { link } = await createPayLink({ partyId: party._id, amount, source: 'CUSTOMER' });
  return { url: link.shortUrl, amount: link.amount };
};

module.exports = { createPayLink, syncPending, cancelPayLink, handleCallback, handleWebhook, payBillOnline, payAccountOnline, recordLinkPaid };
