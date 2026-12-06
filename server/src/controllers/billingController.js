const QRCode = require('qrcode');
const billing = require('../services/billingService');
const payLinks = require('../services/billingPayLinks');
const activity = require('../services/billingActivity');
const { generateBillPdf, generateReceiptPdf, generateStatementPdf } = require('../services/billPdf');
const { sendSuccess } = require('../utils/apiResponse');

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

const safeName = (s) => String(s || 'bill').replace(/[^\w.-]+/g, '-');

const sendPdf = async (res, bill, disposition = 'attachment') => {
  const settings = await billing.loadSettings();
  const pay = billing.billingOf(settings);
  const pdf = await generateBillPdf(bill, { pay, upiLink: bill.status === 'ISSUED' ? billing.upiLink(settings, bill.balance, bill.billNumber) : '' });
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `${disposition}; filename="${safeName(bill.billNumber)}.pdf"`,
    'Cache-Control': 'private, no-store',
  });
  return res.send(pdf);
};

const sendFile = (res, buffer, filename, disposition = 'attachment') => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${disposition}; filename="${safeName(filename)}.pdf"`, 'Cache-Control': 'private, no-store' });
  return res.send(buffer);
};

/* ─── Admin ─────────────────────────────────────────────── */

const summary = handle(async (req, res) => sendSuccess(res, 200, 'Billing summary', await billing.summary()));

const listParties = handle(async (req, res) => {
  const { parties, pagination, summary: s } = await billing.listParties(req.query);
  return res.status(200).json({ success: true, message: 'Customers fetched', data: parties, pagination, summary: s });
});
const searchParties = handle(async (req, res) => sendSuccess(res, 200, 'Customers', await billing.searchParties(req.query.q)));
const createParty = handle(async (req, res) => sendSuccess(res, 201, 'Customer added', await billing.createParty(req.body, req.user)));
const getParty = handle(async (req, res) => sendSuccess(res, 200, 'Customer fetched', await billing.getParty(req.params.id)));
const updateParty = handle(async (req, res) => sendSuccess(res, 200, 'Customer updated', await billing.updateParty(req.params.id, req.body, req.user)));
const partyStatement = handle(async (req, res) => sendSuccess(res, 200, 'Statement', await billing.statement(req.params.id, req.query)));

const listBills = handle(async (req, res) => {
  const { bills, pagination, totals, gstSummary } = await billing.listBills(req.query);
  return res.status(200).json({ success: true, message: 'Bills fetched', data: bills, pagination, totals, summary: { gst: gstSummary } });
});
const exportBills = handle(async (req, res) => {
  const csv = await billing.exportBillsCsv(req.query);
  const stamp = new Date().toISOString().slice(0, 10);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="bills-${stamp}.csv"`, 'Cache-Control': 'no-store' });
  return res.send(csv);
});
const createBill = handle(async (req, res) => sendSuccess(res, 201, 'Bill created', await billing.createBill(req.body, req.user)));
const getBill = handle(async (req, res) => sendSuccess(res, 200, 'Bill fetched', await billing.getBill(req.params.id)));
const updateBill = handle(async (req, res) => sendSuccess(res, 200, 'Bill updated', await billing.updateBill(req.params.id, req.body, req.user)));
const cancelBill = handle(async (req, res) => sendSuccess(res, 200, 'Bill cancelled', await billing.cancelBill(req.params.id, req.body, req.user)));
const billPdf = handle(async (req, res) => sendPdf(res, await billing.getBill(req.params.id), req.query.inline ? 'inline' : 'attachment'));
const draftFromEnquiry = handle(async (req, res) => sendSuccess(res, 200, 'Draft bill', await billing.draftFromEnquiry(req.params.enquiryNumber)));

const searchProducts = handle(async (req, res) => sendSuccess(res, 200, 'Products', await billing.searchProducts(req.query.q)));
const recordPayment = handle(async (req, res) => sendSuccess(res, 201, 'Payment recorded', await billing.recordPayment(req.body, req.user)));
const voidPayment = handle(async (req, res) => sendSuccess(res, 200, 'Payment removed', await billing.voidPayment(req.params.id, req.body, req.user)));

const listPayments = handle(async (req, res) => {
  const { payments, pagination, totals } = await billing.listPayments(req.query);
  return res.status(200).json({ success: true, message: 'Payments fetched', data: payments, pagination, totals });
});
const exportPayments = handle(async (req, res) => {
  const csv = await billing.exportPaymentsCsv(req.query);
  const stamp = new Date().toISOString().slice(0, 10);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="payments-${stamp}.csv"`, 'Cache-Control': 'no-store' });
  return res.send(csv);
});
const getReceipt = handle(async (req, res) => sendSuccess(res, 200, 'Receipt', await billing.getReceipt(req.params.id)));
const receiptPdf = handle(async (req, res) => {
  const r = await billing.getReceipt(req.params.id);
  return sendFile(res, await generateReceiptPdf(r), r.receiptNumber, req.query.inline ? 'inline' : 'attachment');
});
const statementPdf = handle(async (req, res) => {
  const st = await billing.statement(req.params.id, req.query);
  const seller = billing.sellerFrom(await billing.loadSettings());
  return sendFile(res, await generateStatementPdf(st, seller), `statement-${st.party.firmName || st.party.name}-${st.from}-${st.to}`);
});

/* Payment links */
const createPayLink = handle(async (req, res) => {
  const b = req.body || {};
  const { link, reused } = await payLinks.createPayLink({ billId: b.bill || null, partyId: b.bill ? null : b.party, amount: b.amount, source: 'ADMIN', admin: req.user, expiresInDays: b.expiresInDays, notifySms: Boolean(b.notifySms) });
  return sendSuccess(res, 201, reused ? 'Payment link (already made)' : 'Payment link made', { ...link, reused });
});
const syncPayLinks = handle(async (req, res) => sendSuccess(res, 200, 'Checked', await payLinks.syncPending({ billId: req.body?.bill || null, partyId: req.body?.party || null })));
const cancelPayLink = handle(async (req, res) => sendSuccess(res, 200, 'Payment link cancelled', await payLinks.cancelPayLink(req.params.id, req.user)));

/* Activity */
const listActivity = handle(async (req, res) => sendSuccess(res, 200, 'Activity', await activity.listActivity(req.query)));
/** The admin screen reports shares (WhatsApp, link copied, reminder, PDF…). */
const logShare = handle(async (req, res) => {
  const b = req.body || {};
  const channel = activity.SHARE_CHANNELS.includes(b.channel) ? b.channel : null;
  if (!channel) return res.status(400).json({ success: false, message: 'Unknown share type.' });
  let bill = null;
  let party = null;
  let payment = null;
  if (b.bill) bill = await billing.findBill(b.bill);
  if (b.payment) payment = await require('../models').BillPayment.findById(String(b.payment).slice(0, 24)).catch(() => null);
  party = bill ? bill.party : payment ? payment.party : (await billing.findParty(b.party))._id;
  const what = bill ? `bill ${bill.billNumber}` : payment ? `receipt ${payment.receiptNumber}` : 'account statement';
  const TEXT = { WHATSAPP: `Sent ${what} on WhatsApp`, LINK: `Copied the link to ${what}`, REMINDER: 'Sent a payment reminder on WhatsApp', STATEMENT: 'Sent the account statement on WhatsApp', RECEIPT: `Sent ${what} to the customer`, PAY_LINK: 'Sent a payment link on WhatsApp', PDF: `Downloaded the PDF of ${what}`, PRINT: `Printed ${what}` };
  await activity.logActivity({ party, bill: bill?._id || null, payment: payment?._id || null, type: 'SHARED', message: TEXT[channel], meta: { channel, billNumber: bill?.billNumber || '', receiptNumber: payment?.receiptNumber || '', amount: Number(b.amount) || undefined }, actor: req.user });
  return sendSuccess(res, 201, 'Saved', { ok: true });
});

/* ─── Public (share links, no login) ────────────────────── */

const publicBill = handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  return sendSuccess(res, 200, 'Bill', await billing.getPublicBill(req.params.token, { track: req.query.view === '1' }));
});
const publicBillPdf = handle(async (req, res) => {
  const bill = await billing.getPublicBill(req.params.token);
  return sendPdf(res, bill, req.query.inline ? 'inline' : 'attachment');
});
const publicStatement = handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  return sendSuccess(res, 200, 'Statement', await billing.getPublicStatement(req.params.token, req.query, { track: req.query.view === '1' }));
});
const publicStatementPdf = handle(async (req, res) => {
  const st = await billing.getPublicStatement(req.params.token, req.query);
  return sendFile(res, await generateStatementPdf(st, st.seller), `statement-${st.party.firmName || st.party.name}-${st.from}-${st.to}`);
});
const publicReceipt = handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  return sendSuccess(res, 200, 'Receipt', await billing.getPublicReceipt(req.params.token, { track: req.query.view === '1' }));
});
const publicReceiptPdf = handle(async (req, res) => {
  const r = await billing.getPublicReceipt(req.params.token);
  return sendFile(res, await generateReceiptPdf(r), r.receiptNumber, req.query.inline ? 'inline' : 'attachment');
});
const publicPayBill = handle(async (req, res) => sendSuccess(res, 200, 'Payment link', await payLinks.payBillOnline(req.params.token)));
const publicPayAccount = handle(async (req, res) => sendSuccess(res, 200, 'Payment link', await payLinks.payAccountOnline(req.params.token, req.body?.amount)));
const publicPayCallback = handle(async (req, res) => sendSuccess(res, 200, 'Payment status', await payLinks.handleCallback(req.body || {})));

/** UPI QR code (SVG) for paying what is left on a bill or a statement. */
const sendQr = async (res, link) => {
  if (!link) return res.status(404).json({ success: false, message: 'Nothing to pay.' });
  const svg = await QRCode.toString(link, { type: 'svg', margin: 1, width: 240 });
  // Shown as an <img> on the bill page (a different origin in local development).
  res.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'cross-origin' });
  return res.send(svg);
};
const publicBillQr = handle(async (req, res) => {
  const bill = await billing.getPublicBill(req.params.token);
  const settings = await billing.loadSettings();
  return sendQr(res, bill.status === 'ISSUED' ? billing.upiLink(settings, bill.balance, bill.billNumber) : '');
});
const publicStatementQr = handle(async (req, res) => {
  const st = await billing.getPublicStatement(req.params.token, {});
  const settings = await billing.loadSettings();
  return sendQr(res, billing.upiLink(settings, st.currentBalance, `Payment from ${st.party.firmName || st.party.name}`.slice(0, 60)));
});

module.exports = {
  summary,
  listParties,
  searchParties,
  createParty,
  getParty,
  updateParty,
  partyStatement,
  listBills,
  exportBills,
  createBill,
  getBill,
  updateBill,
  cancelBill,
  billPdf,
  draftFromEnquiry,
  searchProducts,
  recordPayment,
  voidPayment,
  listPayments,
  exportPayments,
  getReceipt,
  receiptPdf,
  statementPdf,
  createPayLink,
  syncPayLinks,
  cancelPayLink,
  listActivity,
  logShare,
  publicBill,
  publicStatementPdf,
  publicReceipt,
  publicReceiptPdf,
  publicPayBill,
  publicPayAccount,
  publicPayCallback,
  publicBillPdf,
  publicStatement,
  publicBillQr,
  publicStatementQr,
};
