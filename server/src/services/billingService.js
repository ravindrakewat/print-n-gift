const crypto = require('crypto');
const mongoose = require('mongoose');
const { Party, Bill, BillPayment, BillPayLink, Counter, StoreSettings, Enquiry, Product } = require('../models');
const { logActivity, logView } = require('./billingActivity');
const { PAYMENT_METHODS } = require('../models/BillPayment');
const { LINE_TYPES } = require('../models/Bill');
const ApiError = require('../utils/ApiError');
const { searchTerm, parsePagination, paginationMeta } = require('../utils/queryHelpers');
const { BRAND, brandOf } = require('../utils/brand');

/**
 * Billing for the shop counter and for customers who pay later:
 *  - parties (customer accounts / khata) with an opening balance,
 *  - bills with GST (tax invoice) or without (bill of supply / plain bill), for pieces,
 *    square-feet boards and extra charges, numbered per series and financial year,
 *  - payments for one bill or "on account", spread over the oldest unpaid bills,
 *  - statements for any date range, and public share links for bills and statements.
 *
 * All money is in rupees, rounded to paise; bill totals are rounded to the nearest rupee.
 */

/* ─── Small helpers ─────────────────────────────────────── */

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const MAX_MONEY = 100000000; // ₹10 crore
const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
const IST_OFFSET = 330 * 60 * 1000;

const GST_STATE_CODES = {
  'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', Punjab: '03', Chandigarh: '04', Uttarakhand: '05', Haryana: '06', Delhi: '07',
  Rajasthan: '08', 'Uttar Pradesh': '09', Bihar: '10', Sikkim: '11', 'Arunachal Pradesh': '12', Nagaland: '13', Manipur: '14',
  Mizoram: '15', Tripura: '16', Meghalaya: '17', Assam: '18', 'West Bengal': '19', Jharkhand: '20', Odisha: '21', Chhattisgarh: '22',
  'Madhya Pradesh': '23', Gujarat: '24', 'Dadra and Nagar Haveli and Daman and Diu': '26', Maharashtra: '27', Karnataka: '29', Goa: '30',
  Lakshadweep: '31', Kerala: '32', 'Tamil Nadu': '33', Puducherry: '34', 'Andaman and Nicobar Islands': '35', Telangana: '36',
  'Andhra Pradesh': '37', Ladakh: '38',
};
const STATE_BY_CODE = Object.fromEntries(Object.entries(GST_STATE_CODES).map(([name, code]) => [code, name]));
const stateCodeOf = (state) => {
  const key = Object.keys(GST_STATE_CODES).find((s) => s.toLowerCase() === String(state || '').trim().toLowerCase());
  return key ? GST_STATE_CODES[key] : '';
};
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const newToken = () => crypto.randomBytes(18).toString('base64url');
const isId = (v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v) && /^[a-f0-9]{24}$/i.test(v);
const adminName = (admin) => (admin ? `${admin.firstName || ''} ${admin.lastName || ''}`.trim() || 'Admin' : 'System');
const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');

const money = (value, label, { allowZero = true, allowNegative = false } = {}) => {
  const n = Number(value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(n)) throw new ApiError(400, `${label}: enter an amount.`);
  if (!allowNegative && n < 0) throw new ApiError(400, `${label} cannot be negative.`);
  if (!allowZero && n <= 0) throw new ApiError(400, `${label} must be more than ₹0.`);
  if (Math.abs(n) > MAX_MONEY) throw new ApiError(400, `${label} is too large.`);
  return r2(n);
};

/* ─── Dates (India time) ────────────────────────────────── */

/** 'YYYY-MM-DD' → the start of that day in India. Anything else → null. */
const parseDay = (value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) - IST_OFFSET);
  return Number.isNaN(d.getTime()) ? null : d;
};
const istParts = (date) => {
  const d = new Date(new Date(date).getTime() + IST_OFFSET);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
};
const dayKey = (date) => {
  const { y, m, d } = istParts(date);
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
const startOfToday = () => parseDay(dayKey(new Date()));
const DAY = 86400000;

/** Financial year label for a date: April 2026 – March 2027 → "26-27". */
const financialYear = (date) => {
  const { y, m } = istParts(date);
  const start = m >= 3 ? y : y - 1;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
};
/** First and last day of the financial year containing `date`. */
const fyRange = (date = new Date()) => {
  const { y, m } = istParts(date);
  const start = m >= 3 ? y : y - 1;
  return { from: parseDay(`${start}-04-01`), to: new Date(parseDay(`${start + 1}-04-01`).getTime() - 1) };
};

/** Date range from ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive), or null bounds. */
const rangeFrom = (query = {}) => {
  const from = parseDay(query.from);
  const toDay = parseDay(query.to);
  return { from, to: toDay ? new Date(toDay.getTime() + DAY - 1) : null };
};

/* ─── Settings ──────────────────────────────────────────── */

const loadSettings = async () => (await StoreSettings.findOne().lean()) || {};

const sellerFrom = (s) => {
  const a = s.businessAddress || {};
  const state = s.stateName || a.state || '';
  return {
    name: brandOf(s.legalBusinessName || s.storeName),
    address: [a.addressLine1, a.addressLine2, a.city, state, a.pincode].filter(Boolean).join(', '),
    gstin: s.gstin || '',
    state,
    stateCode: stateCodeOf(state) || s.stateCode || a.stateCode || '',
    phone: s.invoiceContactPhone || s.supportPhone || '',
    email: s.invoiceContactEmail || s.supportEmail || '',
  };
};

const billingOf = (s) => ({
  upiId: s.billing?.upiId || '',
  bankName: s.billing?.bankName || '',
  accountName: s.billing?.accountName || '',
  accountNumber: s.billing?.accountNumber || '',
  ifsc: s.billing?.ifsc || '',
  branch: s.billing?.branch || '',
  taxPrefix: s.billing?.taxPrefix || 'PNG',
  billPrefix: s.billing?.billPrefix || 'PNGB',
  defaultGstRate: s.billing?.defaultGstRate ?? 18,
  terms: s.billing?.terms ?? '',
});

/* ─── Parties ───────────────────────────────────────────── */

const partyAddress = (p) => [p.addressLine1, p.addressLine2, p.city, p.state, p.pincode].filter(Boolean).join(', ');

/** Validate party fields from the admin form. `partial` keeps fields that are not sent. */
const parsePartyInput = (body = {}, { partial = false } = {}) => {
  const out = {};
  const has = (k) => !partial || body[k] !== undefined;

  if (has('name')) {
    out.name = str(body.name, 100);
    if (out.name.length < 2) throw new ApiError(400, 'Enter the customer name.');
  }
  if (has('firmName')) out.firmName = str(body.firmName, 120);
  if (has('phone')) {
    const digits = String(body.phone || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    if (digits && !/^[6-9]\d{9}$/.test(digits)) throw new ApiError(400, 'Enter a valid 10-digit mobile number.');
    out.phone = digits;
  }
  if (has('email')) {
    out.email = str(body.email, 120).toLowerCase();
    if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw new ApiError(400, 'Enter a valid email address.');
  }
  if (has('gstin')) {
    out.gstin = str(body.gstin, 15).toUpperCase();
    if (out.gstin && !GSTIN_RE.test(out.gstin)) throw new ApiError(400, 'That GSTIN does not look right (15 characters, e.g. 23ABCDE1234F1Z5).');
  }
  for (const k of ['addressLine1', 'addressLine2']) if (has(k)) out[k] = str(body[k], 200);
  if (has('city')) out.city = str(body.city, 80);
  if (has('pincode')) {
    out.pincode = str(body.pincode, 6);
    if (out.pincode && !/^\d{6}$/.test(out.pincode)) throw new ApiError(400, 'Pincode should be 6 digits.');
  }
  if (has('state')) out.state = str(body.state, 80);
  // A GSTIN tells us the state when it was left empty.
  if (out.gstin && !out.state && STATE_BY_CODE[out.gstin.slice(0, 2)]) out.state = STATE_BY_CODE[out.gstin.slice(0, 2)];
  if (out.state !== undefined) out.stateCode = stateCodeOf(out.state);
  if (has('openingBalance')) out.openingBalance = body.openingBalance === '' || body.openingBalance == null ? 0 : money(body.openingBalance, 'Opening balance', { allowNegative: true });
  if (has('openingBalanceDate')) out.openingBalanceDate = parseDay(body.openingBalanceDate) || null;
  if (has('notes')) out.notes = str(body.notes, 1000);
  return out;
};

const createParty = async (body, admin) => {
  const data = parsePartyInput(body);
  if (data.phone) {
    const same = await Party.findOne({ phone: data.phone, name: new RegExp(`^${searchTerm(data.name)}$`, 'i'), isActive: true });
    if (same) throw new ApiError(409, 'A customer with this name and mobile number already exists.', [], { partyId: String(same._id) });
  }
  const party = await Party.create({ ...data, shareToken: newToken(), notes: data.notes || '' });
  await logActivity({ party: party._id, type: 'PARTY_CREATED', message: `Customer account opened: ${party.firmName || party.name}`, meta: { name: party.firmName || party.name, openingBalance: party.openingBalance || 0 }, actor: admin });
  return party;
};

const PARTY_FIELD_LABEL = { name: 'Name', firmName: 'Firm', phone: 'Mobile', email: 'Email', gstin: 'GSTIN', addressLine1: 'Address', addressLine2: 'Address', city: 'City', state: 'State', pincode: 'Pincode', openingBalance: 'Opening balance', openingBalanceDate: 'Opening balance date', notes: 'Notes' };
const plain = (v) => (v instanceof Date ? dayKey(v) : v === null || v === undefined ? '' : String(v));

const updateParty = async (id, body, admin) => {
  const party = await findParty(id);
  const data = parsePartyInput(body, { partial: true });
  const changes = Object.keys(data)
    .filter((k) => PARTY_FIELD_LABEL[k] && plain(party[k]) !== plain(data[k]))
    .map((k) => ({ field: PARTY_FIELD_LABEL[k], from: plain(party[k]).slice(0, 80), to: plain(data[k]).slice(0, 80) }));
  Object.assign(party, data);
  await party.save();
  if (changes.length) {
    await logActivity({ party: party._id, type: 'PARTY_UPDATED', message: `Customer details changed: ${changes.map((c) => c.field).join(', ')}`, meta: { changes }, actor: admin });
  }
  await reconcileParty(party._id);
  return party;
};

const findParty = async (id) => {
  const party = isId(String(id)) ? await Party.findById(id) : null;
  if (!party) throw new ApiError(404, 'Customer account not found.');
  return party;
};

/** billed / paid totals per party (issued bills and active payments only). */
const totalsByParty = async (partyIds = null) => {
  const match = partyIds ? { party: { $in: partyIds } } : {};
  const [bills, payments] = await Promise.all([
    Bill.aggregate([{ $match: { ...match, status: 'ISSUED' } }, { $group: { _id: '$party', billed: { $sum: '$grandTotal' }, count: { $sum: 1 }, last: { $max: '$billDate' } } }]),
    BillPayment.aggregate([{ $match: { ...match, status: 'ACTIVE' } }, { $group: { _id: '$party', paid: { $sum: '$amount' }, last: { $max: '$date' } } }]),
  ]);
  const map = new Map();
  const get = (id) => {
    const k = String(id);
    if (!map.has(k)) map.set(k, { billed: 0, paid: 0, bills: 0, lastBill: null, lastPayment: null });
    return map.get(k);
  };
  bills.forEach((b) => Object.assign(get(b._id), { billed: b.billed, bills: b.count, lastBill: b.last }));
  payments.forEach((p) => Object.assign(get(p._id), { paid: p.paid, lastPayment: p.last }));
  return map;
};

const withBalance = (party, totals) => {
  const t = totals.get(String(party._id)) || { billed: 0, paid: 0, bills: 0, lastBill: null, lastPayment: null };
  const p = party.toObject ? party.toObject() : party;
  return { ...p, address: partyAddress(p), billed: r2(t.billed), paid: r2(t.paid), billCount: t.bills, lastBill: t.lastBill, lastPayment: t.lastPayment, balance: r2((p.openingBalance || 0) + t.billed - t.paid) };
};

const listParties = async (query = {}) => {
  const filter = { isActive: true };
  const term = searchTerm(query.search);
  if (term) {
    const digits = term.replace(/\D/g, '');
    filter.$or = [{ name: { $regex: term, $options: 'i' } }, { firmName: { $regex: term, $options: 'i' } }, { gstin: { $regex: term, $options: 'i' } }];
    if (digits.length >= 3) filter.$or.push({ phone: { $regex: digits } });
  }
  const parties = await Party.find(filter).select('-__v').sort({ name: 1 }).limit(2000).lean();
  const totals = await totalsByParty(parties.map((p) => p._id));
  let rows = parties.map((p) => withBalance(p, totals));
  if (query.dues === '1') rows = rows.filter((p) => p.balance > 0.5).sort((a, b) => b.balance - a.balance);
  if (query.advance === '1') rows = rows.filter((p) => p.balance < -0.5);
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
  const summary = {
    receivable: r2(rows.reduce((s, p) => s + Math.max(0, p.balance), 0)),
    advance: r2(rows.reduce((s, p) => s + Math.max(0, -p.balance), 0)),
    withDues: rows.filter((p) => p.balance > 0.5).length,
  };
  return { parties: rows.slice(skip, skip + limit), pagination: paginationMeta(rows.length, page, limit), summary };
};

/** Quick search for the bill form's customer picker. */
const searchParties = async (q) => {
  const { parties } = await listParties({ search: q, limit: 8 });
  return parties.map(({ _id, name, firmName, phone, gstin, state, balance }) => ({ _id, name, firmName, phone, gstin, state, balance }));
};

const getParty = async (id) => {
  const party = await findParty(id);
  const totals = await totalsByParty([party._id]);
  const [bills, payments] = await Promise.all([
    Bill.find({ party: party._id }).select('billNumber billDate grandTotal amountPaid balance paymentStatus status gst enquiryNumber dueDate').sort({ billDate: -1, createdAt: -1 }).limit(200).lean(),
    BillPayment.find({ party: party._id }).select('-__v').sort({ date: -1, createdAt: -1 }).limit(200).lean(),
  ]);
  const payLinks = await BillPayLink.find({ party: party._id }).select('-__v').sort({ createdAt: -1 }).limit(30).lean();
  return { ...withBalance(party, totals), bills, payments, payLinks };
};

/* ─── Bill lines and totals ─────────────────────────────── */

const DEFAULT_UNIT = { PRODUCT: 'pcs', SQFT: 'sq.ft', CHARGE: 'job' };

const parseLine = (raw = {}, i, { gst }) => {
  const n = i + 1;
  const type = LINE_TYPES.includes(raw.type) ? raw.type : 'PRODUCT';
  const description = str(raw.description, 300);
  if (!description) throw new ApiError(400, `Line ${n}: enter what this line is for.`);
  const num = (v, label, { min = 0, max = 1000000 } = {}) => {
    const x = Number(v);
    if (v === '' || v === null || v === undefined || !Number.isFinite(x) || x < min || x > max) throw new ApiError(400, `Line ${n}: enter a valid ${label}.`);
    return x;
  };
  const line = { type, description, hsn: str(raw.hsn, 12).toUpperCase(), product: isId(String(raw.product || '')) ? raw.product : null };

  if (type === 'SQFT') {
    line.width = r2(num(raw.width, 'width', { min: 0.01, max: 10000 }));
    line.height = r2(num(raw.height, 'height', { min: 0.01, max: 10000 }));
    line.pieces = raw.pieces === '' || raw.pieces == null ? 1 : Math.round(num(raw.pieces, 'number of pieces', { min: 1, max: 100000 }));
    line.quantity = r2(line.width * line.height * line.pieces);
  } else {
    line.quantity = r2(num(raw.quantity, 'quantity', { min: 0.01 }));
  }
  line.unit = str(raw.unit, 12) || DEFAULT_UNIT[type];
  line.rate = r2(num(raw.rate, 'rate', { max: MAX_MONEY }));
  const gross = r2(line.quantity * line.rate);
  line.discount = raw.discount === '' || raw.discount == null ? 0 : r2(num(raw.discount, 'discount', { max: MAX_MONEY }));
  if (line.discount > gross) throw new ApiError(400, `Line ${n}: the discount is more than the line amount.`);
  if (gst) {
    const rate = Number(raw.gstRate);
    if (!GST_RATES.includes(rate)) throw new ApiError(400, `Line ${n}: choose a GST rate (0, 5, 12, 18 or 28%).`);
    line.gstRate = rate;
  } else {
    line.gstRate = 0;
  }
  return line;
};

/** Work out tax and totals for parsed lines. Pure: used for saving and for tests. */
const computeBill = (lines, { gst, priceMode = 'EXCLUSIVE', interState = false }) => {
  const items = lines.map((l) => {
    const amount = r2(l.quantity * l.rate - (l.discount || 0));
    let taxable = amount;
    let tax = 0;
    if (gst && l.gstRate > 0) {
      if (priceMode === 'INCLUSIVE') {
        taxable = r2((amount * 100) / (100 + l.gstRate));
        tax = r2(amount - taxable);
      } else {
        tax = r2((amount * l.gstRate) / 100);
      }
    }
    const cgst = gst && !interState ? r2(tax / 2) : 0;
    const sgst = gst && !interState ? r2(tax - cgst) : 0;
    const igst = gst && interState ? tax : 0;
    return { ...l, amount, taxableValue: taxable, cgst, sgst, igst, total: r2(taxable + tax) };
  });
  const sum = (k) => r2(items.reduce((s, x) => s + x[k], 0));
  const exact = sum('total');
  const grandTotal = Math.round(exact);
  return {
    items,
    subtotal: sum('amount'),
    taxableValue: sum('taxableValue'),
    cgst: sum('cgst'),
    sgst: sum('sgst'),
    igst: sum('igst'),
    totalTax: r2(sum('cgst') + sum('sgst') + sum('igst')),
    roundOff: r2(grandTotal - exact),
    grandTotal,
  };
};

/* ─── Allocation: where each payment went ───────────────── */

/**
 * Recalculate, for one party, how much of each bill is paid. Payments for a specific bill
 * go to that bill first; everything else (payments on account, overpayments, an opening
 * advance) pays the opening balance and then the oldest unpaid bills. Whatever is left is
 * the customer's advance.
 */
const reconcileParty = async (partyId) => {
  const party = await Party.findById(partyId).lean();
  if (!party) return;
  const [bills, payments] = await Promise.all([
    Bill.find({ party: partyId, status: 'ISSUED' }).select('billNumber grandTotal billDate createdAt amountPaid balance paymentStatus').sort({ billDate: 1, createdAt: 1 }).lean(),
    BillPayment.find({ party: partyId, status: 'ACTIVE' }).select('bill amount date createdAt allocations unallocated').sort({ date: 1, createdAt: 1 }).lean(),
  ]);
  const due = new Map(bills.map((b) => [String(b._id), b.grandTotal]));
  const paid = new Map(bills.map((b) => [String(b._id), 0]));
  const allocs = new Map(payments.map((p) => [String(p._id), []]));
  const left = new Map(payments.map((p) => [String(p._id), p.amount]));
  const numberOf = new Map(bills.map((b) => [String(b._id), b.billNumber]));

  const give = (payId, billId, amount) => {
    if (amount <= 0) return;
    due.set(billId, r2(due.get(billId) - amount));
    paid.set(billId, r2(paid.get(billId) + amount));
    left.set(payId, r2(left.get(payId) - amount));
    const list = allocs.get(payId);
    const existing = list.find((a) => a.bill === billId);
    if (existing) existing.amount = r2(existing.amount + amount);
    else list.push({ bill: billId, billNumber: numberOf.get(billId), amount: r2(amount) });
  };

  // 1. Payments made for a particular bill.
  for (const p of payments) {
    const id = p.bill && String(p.bill);
    if (id && due.has(id)) give(String(p._id), id, Math.min(left.get(String(p._id)), due.get(id)));
  }
  // 2. An opening advance is used up first, against the oldest bills.
  let openingDue = Math.max(0, party.openingBalance || 0);
  let openingCredit = Math.max(0, -(party.openingBalance || 0));
  for (const b of bills) {
    const id = String(b._id);
    const x = Math.min(openingCredit, due.get(id));
    if (x > 0) {
      due.set(id, r2(due.get(id) - x));
      paid.set(id, r2(paid.get(id) + x));
      openingCredit = r2(openingCredit - x);
    }
  }
  // 3. The rest of every payment: opening balance first, then the oldest unpaid bills.
  for (const p of payments) {
    const pid = String(p._id);
    if (openingDue > 0 && left.get(pid) > 0) {
      const x = Math.min(openingDue, left.get(pid));
      openingDue = r2(openingDue - x);
      left.set(pid, r2(left.get(pid) - x));
    }
    for (const b of bills) {
      if (left.get(pid) <= 0) break;
      const bid = String(b._id);
      if (due.get(bid) > 0) give(pid, bid, Math.min(left.get(pid), due.get(bid)));
    }
  }

  const billOps = bills
    .map((b) => {
      const id = String(b._id);
      const amountPaid = r2(paid.get(id));
      const balance = r2(Math.max(0, b.grandTotal - amountPaid));
      const paymentStatus = balance <= 0 ? 'PAID' : amountPaid > 0 ? 'PARTIAL' : 'UNPAID';
      if (b.amountPaid === amountPaid && b.balance === balance && b.paymentStatus === paymentStatus) return null;
      return { updateOne: { filter: { _id: b._id }, update: { $set: { amountPaid, balance, paymentStatus } } } };
    })
    .filter(Boolean);
  const payOps = payments.map((p) => ({
    updateOne: { filter: { _id: p._id }, update: { $set: { allocations: allocs.get(String(p._id)), unallocated: r2(Math.max(0, left.get(String(p._id)))) } } },
  }));
  if (billOps.length) await Bill.bulkWrite(billOps);
  if (payOps.length) await BillPayment.bulkWrite(payOps);
  // Cancelled bills owe nothing.
  await Bill.updateMany({ party: partyId, status: 'CANCELLED', $or: [{ balance: { $ne: 0 } }, { amountPaid: { $ne: 0 } }] }, { $set: { balance: 0, amountPaid: 0 } });
};

/* ─── Payment records (each gets a receipt number) ──────── */

/** Save a payment with the next receipt number (RCPT/26-27/0001) and a receipt link. */
const createPaymentRecord = async (data) => {
  const fy = financialYear(data.date || new Date());
  const seq = await Counter.next(`receipt:${fy}`);
  return BillPayment.create({ ...data, receiptNumber: `RCPT/${fy}/${String(seq).padStart(4, '0')}`, receiptToken: newToken() });
};

/** Older payments saved before receipts existed get a number the first time it is needed. */
const ensureReceipt = async (payment) => {
  if (payment.receiptNumber && payment.receiptToken) return payment;
  const fy = financialYear(payment.date || payment.createdAt || new Date());
  const seq = await Counter.next(`receipt:${fy}`);
  const set = { receiptNumber: payment.receiptNumber || `RCPT/${fy}/${String(seq).padStart(4, '0')}`, receiptToken: payment.receiptToken || newToken() };
  await BillPayment.updateOne({ _id: payment._id }, { $set: set });
  return { ...(payment.toObject ? payment.toObject() : payment), ...set };
};

const METHOD_TEXT = { CASH: 'Cash', UPI: 'UPI', BANK: 'Bank transfer', CHEQUE: 'Cheque', CARD: 'Card', RAZORPAY: 'Online (Razorpay)', OTHER: 'Other' };
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/* ─── Bills ─────────────────────────────────────────────── */

const findBill = async (id) => {
  const bill = isId(String(id)) ? await Bill.findById(id) : null;
  if (!bill) throw new ApiError(404, 'Bill not found.');
  return bill;
};

/** Read and check everything about a bill from the form, without saving. */
const prepareBill = async (body, { settings, party, existing = null }) => {
  const gst = existing ? existing.gst : Boolean(body.gst);
  const seller = sellerFrom(settings);
  if (gst && !seller.gstin) throw new ApiError(400, 'Add your GSTIN in Settings → Invoices & GST before making GST bills.');
  const billDate = body.billDate !== undefined ? parseDay(body.billDate) : existing?.billDate || startOfToday();
  if (!billDate) throw new ApiError(400, 'Choose a valid bill date.');
  if (billDate.getTime() > Date.now() + 2 * DAY) throw new ApiError(400, 'The bill date cannot be in the future.');
  if (existing && financialYear(billDate) !== existing.financialYear) throw new ApiError(400, 'The bill date must stay in the same financial year. Cancel this bill and make a new one instead.');
  let dueDate = existing?.dueDate || null;
  if (body.dueDate !== undefined) dueDate = body.dueDate ? parseDay(body.dueDate) : null;
  if (dueDate && dueDate < billDate) throw new ApiError(400, 'The due date cannot be before the bill date.');

  const rawItems = Array.isArray(body.items) ? body.items : existing ? null : [];
  if (rawItems && rawItems.length === 0) throw new ApiError(400, 'Add at least one line to the bill.');
  if (rawItems && rawItems.length > 100) throw new ApiError(400, 'A bill can have up to 100 lines.');
  const priceMode = body.priceMode !== undefined ? (body.priceMode === 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE') : existing?.priceMode || 'EXCLUSIVE';
  const interState = Boolean(gst && party.stateCode && seller.stateCode && party.stateCode !== seller.stateCode);
  const lines = rawItems ? rawItems.map((raw, i) => parseLine(raw, i, { gst })) : existing.items.map((l) => (l.toObject ? l.toObject() : l));
  const totals = computeBill(lines, { gst, priceMode, interState });
  if (totals.grandTotal <= 0) throw new ApiError(400, 'The bill total must be more than ₹0.');

  return {
    gst,
    priceMode,
    billDate,
    dueDate,
    interState,
    placeOfSupply: party.state ? `${party.state}${party.stateCode ? ` (${party.stateCode})` : ''}` : seller.state ? `${seller.state}${seller.stateCode ? ` (${seller.stateCode})` : ''}` : '',
    partySnapshot: {
      name: party.name,
      firmName: party.firmName || '',
      phone: party.phone || '',
      email: party.email || '',
      gstin: party.gstin || '',
      address: partyAddress(party),
      state: party.state || '',
      stateCode: party.stateCode || '',
    },
    seller,
    notes: body.notes !== undefined ? str(body.notes, 1000) : existing?.notes || '',
    terms: body.terms !== undefined ? str(body.terms, 1500) : existing ? existing.terms : billingOf(settings).terms,
    ...totals,
  };
};

const resolvePartyForBill = async (body, admin) => {
  if (body.party) return findParty(body.party);
  if (body.newParty && typeof body.newParty === 'object') {
    try {
      return await createParty(body.newParty, admin);
    } catch (err) {
      // Same name + mobile already saved: use that account rather than failing.
      if (err.statusCode === 409 && err.data?.partyId) return findParty(err.data.partyId);
      throw err;
    }
  }
  throw new ApiError(400, 'Choose the customer for this bill.');
};

const parsePayNow = (payNow) => {
  if (!payNow || typeof payNow !== 'object' || payNow.amount === '' || payNow.amount == null || Number(payNow.amount) === 0) return null;
  const amount = money(payNow.amount, 'Amount received', { allowZero: false });
  if (!PAYMENT_METHODS.includes(payNow.method)) throw new ApiError(400, 'Choose how the payment was received.');
  return { amount, method: payNow.method, reference: str(payNow.reference, 120) };
};

const createBill = async (body = {}, admin) => {
  const settings = await loadSettings();
  const payNow = parsePayNow(body.payNow);
  let enquiry = null;
  if (body.enquiryNumber) {
    enquiry = await Enquiry.findOne({ enquiryNumber: String(body.enquiryNumber).toUpperCase() });
    if (!enquiry) throw new ApiError(404, 'Enquiry not found.');
  }
  // Check the bill before creating a new customer, so a mistake does not leave one behind.
  if (!body.party && body.newParty) parsePartyInput(body.newParty);
  const party = await resolvePartyForBill(body, admin);
  const data = await prepareBill(body, { settings, party });

  const series = data.gst ? 'TAX' : 'BILL';
  const fy = financialYear(data.billDate);
  const b = billingOf(settings);
  const seq = await Counter.next(`bill:${series}:${fy}`);
  const billNumber = `${data.gst ? b.taxPrefix : b.billPrefix}/${fy}/${String(seq).padStart(4, '0')}`;

  const bill = await Bill.create({
    ...data,
    billNumber,
    series,
    financialYear: fy,
    party: party._id,
    enquiry: enquiry?._id || null,
    enquiryNumber: enquiry?.enquiryNumber || '',
    balance: data.grandTotal,
    shareToken: newToken(),
    createdBy: adminName(admin),
  });

  await logActivity({ party: party._id, bill: bill._id, type: 'BILL_CREATED', message: `Bill ${billNumber} made for ${inr(bill.grandTotal)}`, meta: { billNumber, total: bill.grandTotal, gst: bill.gst, enquiryNumber: bill.enquiryNumber }, actor: admin });
  if (payNow) {
    const p = await createPaymentRecord({ party: party._id, bill: bill._id, date: data.billDate, ...payNow, note: 'Paid at billing', createdBy: adminName(admin) });
    await logActivity({ party: party._id, bill: bill._id, payment: p._id, type: 'PAYMENT_RECORDED', message: `${inr(p.amount)} received by ${METHOD_TEXT[p.method]} at billing (${p.receiptNumber})`, meta: { amount: p.amount, method: p.method, reference: p.reference, receiptNumber: p.receiptNumber, billNumber }, actor: admin });
  }
  if (enquiry) await importEnquiryPayments(enquiry, bill);
  await reconcileParty(party._id);
  return getBill(bill._id);
};

const updateBill = async (id, body = {}, admin) => {
  const bill = await findBill(id);
  if (bill.status === 'CANCELLED') throw new ApiError(400, 'A cancelled bill cannot be changed.');
  if (body.gst !== undefined && Boolean(body.gst) !== bill.gst) {
    throw new ApiError(400, 'A bill cannot switch between GST and non-GST. Cancel it and make a new bill instead.');
  }
  const oldParty = String(bill.party);
  let party = await findParty(bill.party);
  if (body.party && String(body.party) !== oldParty) {
    const linked = await BillPayment.countDocuments({ bill: bill._id, status: 'ACTIVE' });
    if (linked) throw new ApiError(400, 'This bill already has payments, so its customer cannot be changed. Cancel it and make a new bill instead.');
    party = await findParty(body.party);
  }
  const settings = await loadSettings();
  const data = await prepareBill(body, { settings, party, existing: bill });
  // Keep the seller details the bill was issued with.
  delete data.seller;
  const before = { total: bill.grandTotal, date: dayKey(bill.billDate), due: bill.dueDate ? dayKey(bill.dueDate) : '', lines: bill.items.length, party: bill.partySnapshot?.firmName || bill.partySnapshot?.name || '', notes: bill.notes || '' };
  const itemsBefore = JSON.stringify(bill.items.map((l) => [l.description, l.quantity, l.rate, l.discount, l.gstRate]));
  Object.assign(bill, data, { party: party._id, updatedBy: adminName(admin) });
  await bill.save();
  const after = { total: bill.grandTotal, date: dayKey(bill.billDate), due: bill.dueDate ? dayKey(bill.dueDate) : '', lines: bill.items.length, party: bill.partySnapshot?.firmName || bill.partySnapshot?.name || '', notes: bill.notes || '' };
  const LABEL = { total: 'Total', date: 'Bill date', due: 'Due date', lines: 'Lines', party: 'Customer', notes: 'Notes' };
  const changes = Object.keys(LABEL)
    .filter((k) => String(before[k]) !== String(after[k]))
    .map((k) => ({ field: LABEL[k], from: String(before[k]).slice(0, 80), to: String(after[k]).slice(0, 80) }));
  if (itemsBefore !== JSON.stringify(bill.items.map((l) => [l.description, l.quantity, l.rate, l.discount, l.gstRate])) && !changes.some((c) => c.field === 'Lines')) changes.push({ field: 'Items', from: '', to: '' });
  await logActivity({ party: party._id, bill: bill._id, type: 'BILL_UPDATED', message: `Bill ${bill.billNumber} edited${changes.length ? `: ${changes.map((c) => (c.from || c.to ? `${c.field} ${c.from} → ${c.to}` : c.field)).join(', ')}` : ''}`, meta: { billNumber: bill.billNumber, changes }, actor: admin });
  await reconcileParty(party._id);
  if (String(party._id) !== oldParty) await reconcileParty(oldParty);
  return getBill(bill._id);
};

const cancelBill = async (id, body = {}, admin) => {
  const bill = await findBill(id);
  if (bill.status === 'CANCELLED') return getBill(bill._id);
  bill.status = 'CANCELLED';
  bill.cancelReason = str(body.reason, 300);
  bill.cancelledAt = new Date();
  bill.updatedBy = adminName(admin);
  await bill.save();
  await reconcileParty(bill.party);
  await logActivity({ party: bill.party, bill: bill._id, type: 'BILL_CANCELLED', message: `Bill ${bill.billNumber} cancelled${bill.cancelReason ? `: ${bill.cancelReason}` : ''}`, meta: { billNumber: bill.billNumber, total: bill.grandTotal, reason: bill.cancelReason }, actor: admin });
  return getBill(bill._id);
};

/** A bill with the payments that went towards it. */
const getBill = async (id) => {
  const bill = isId(String(id)) ? await Bill.findById(id).lean() : null;
  if (!bill) throw new ApiError(404, 'Bill not found.');
  const [payments, payLinks] = await Promise.all([
    BillPayment.find({ status: 'ACTIVE', 'allocations.bill': bill._id }).select('date method amount reference note allocations bill receiptNumber receiptToken gateway').sort({ date: 1 }).lean(),
    BillPayLink.find({ bill: bill._id }).select('-__v').sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  return {
    ...bill,
    payLinks,
    payments: payments.map((p) => ({
      _id: p._id,
      date: p.date,
      method: p.method,
      reference: p.reference,
      note: p.note,
      amount: p.amount,
      receiptNumber: p.receiptNumber || '',
      receiptToken: p.receiptToken || '',
      gateway: p.gateway ? { method: p.gateway.method, vpa: p.gateway.vpa, bank: p.gateway.bank, wallet: p.gateway.wallet, cardNetwork: p.gateway.cardNetwork, cardLast4: p.gateway.cardLast4 } : null,
      appliedHere: r2(p.allocations.filter((a) => String(a.bill) === String(bill._id)).reduce((s, a) => s + a.amount, 0)),
    })),
  };
};

const billFilter = (query = {}) => {
  const filter = {};
  const term = searchTerm(query.search);
  if (term) {
    filter.$or = [
      { billNumber: { $regex: term, $options: 'i' } },
      { 'partySnapshot.name': { $regex: term, $options: 'i' } },
      { 'partySnapshot.firmName': { $regex: term, $options: 'i' } },
      { 'partySnapshot.phone': { $regex: term.replace(/\D/g, '') || term } },
      { enquiryNumber: { $regex: term, $options: 'i' } },
    ];
  }
  if (query.status === 'CANCELLED') filter.status = 'CANCELLED';
  else if (['UNPAID', 'PARTIAL', 'PAID'].includes(query.status)) Object.assign(filter, { status: 'ISSUED', paymentStatus: query.status });
  else if (query.status === 'DUE') Object.assign(filter, { status: 'ISSUED', paymentStatus: { $in: ['UNPAID', 'PARTIAL'] } });
  else if (query.status === 'OVERDUE') Object.assign(filter, { status: 'ISSUED', paymentStatus: { $in: ['UNPAID', 'PARTIAL'] }, dueDate: { $ne: null, $lt: startOfToday() } });
  if (query.gst === 'yes') filter.gst = true;
  if (query.gst === 'no') filter.gst = false;
  if (isId(String(query.party || ''))) filter.party = new mongoose.Types.ObjectId(query.party);
  if (typeof query.enquiry === 'string' && query.enquiry) filter.enquiryNumber = query.enquiry.toUpperCase().slice(0, 40);
  const { from, to } = rangeFrom(query);
  if (from || to) filter.billDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  return filter;
};

const listBills = async (query = {}) => {
  const filter = billFilter(query);
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
  const issued = { ...filter, status: filter.status === 'CANCELLED' ? '__none__' : 'ISSUED' };
  const [bills, total, sums, gstSummary] = await Promise.all([
    Bill.find(filter).select('billNumber billDate partySnapshot.name partySnapshot.firmName partySnapshot.phone party grandTotal amountPaid balance paymentStatus status gst enquiryNumber dueDate').sort({ billDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    Bill.countDocuments(filter),
    Bill.aggregate([{ $match: issued }, { $group: { _id: null, count: { $sum: 1 }, billed: { $sum: '$grandTotal' }, paid: { $sum: '$amountPaid' }, due: { $sum: '$balance' }, tax: { $sum: '$totalTax' } } }]),
    Bill.aggregate([
      { $match: { ...issued, gst: true } },
      { $unwind: '$items' },
      { $group: { _id: '$items.gstRate', taxable: { $sum: '$items.taxableValue' }, cgst: { $sum: '$items.cgst' }, sgst: { $sum: '$items.sgst' }, igst: { $sum: '$items.igst' } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const s = sums[0] || { count: 0, billed: 0, paid: 0, due: 0, tax: 0 };
  return {
    bills,
    pagination: paginationMeta(total, page, limit),
    totals: { count: s.count, billed: r2(s.billed), paid: r2(s.paid), due: r2(s.due), tax: r2(s.tax) },
    gstSummary: gstSummary.map((g) => ({ rate: g._id, taxable: r2(g.taxable), cgst: r2(g.cgst), sgst: r2(g.sgst), igst: r2(g.igst) })),
  };
};

/** Overview numbers for the billing pages. */
const summary = async () => {
  const today = startOfToday();
  const { y, m } = istParts(today);
  const monthStart = parseDay(`${y}-${String(m + 1).padStart(2, '0')}-01`);
  const fy = fyRange(today);
  const [month, received, fyBilled, totals, parties, overdue] = await Promise.all([
    Bill.aggregate([{ $match: { status: 'ISSUED', billDate: { $gte: monthStart } } }, { $group: { _id: null, billed: { $sum: '$grandTotal' }, count: { $sum: 1 } } }]),
    BillPayment.aggregate([{ $match: { status: 'ACTIVE', date: { $gte: monthStart } } }, { $group: { _id: null, amount: { $sum: '$amount' } } }]),
    Bill.aggregate([{ $match: { status: 'ISSUED', billDate: { $gte: fy.from, $lte: fy.to } } }, { $group: { _id: null, billed: { $sum: '$grandTotal' } } }]),
    totalsByParty(),
    Party.find({ isActive: true }).select('openingBalance').lean(),
    Bill.aggregate([{ $match: { status: 'ISSUED', paymentStatus: { $in: ['UNPAID', 'PARTIAL'] }, dueDate: { $ne: null, $lt: today } } }, { $group: { _id: null, amount: { $sum: '$balance' }, count: { $sum: 1 } } }]),
  ]);
  let receivable = 0;
  let withDues = 0;
  for (const p of parties) {
    const t = totals.get(String(p._id)) || { billed: 0, paid: 0 };
    const bal = (p.openingBalance || 0) + t.billed - t.paid;
    if (bal > 0.5) {
      receivable += bal;
      withDues += 1;
    }
  }
  return {
    monthBilled: r2(month[0]?.billed || 0),
    monthBills: month[0]?.count || 0,
    monthReceived: r2(received[0]?.amount || 0),
    yearBilled: r2(fyBilled[0]?.billed || 0),
    receivable: r2(receivable),
    partiesWithDues: withDues,
    overdueAmount: r2(overdue[0]?.amount || 0),
    overdueBills: overdue[0]?.count || 0,
    financialYear: financialYear(today),
  };
};

/* ─── Payments ──────────────────────────────────────────── */

const recordPayment = async (body = {}, admin) => {
  let bill = null;
  if (body.bill) {
    bill = await findBill(body.bill);
    if (bill.status === 'CANCELLED') throw new ApiError(400, 'This bill is cancelled. Record the payment on the customer account instead.');
  }
  const party = bill ? await findParty(bill.party) : await findParty(body.party);
  const amount = money(body.amount, 'Amount', { allowZero: false });
  if (!PAYMENT_METHODS.includes(body.method)) throw new ApiError(400, 'Choose how the payment was received.');
  const date = body.date ? parseDay(body.date) : startOfToday();
  if (!date) throw new ApiError(400, 'Choose a valid payment date.');
  if (date.getTime() > Date.now() + 2 * DAY) throw new ApiError(400, 'The payment date cannot be in the future.');
  const payment = await createPaymentRecord({
    party: party._id,
    bill: bill?._id || null,
    date,
    amount,
    method: body.method,
    reference: str(body.reference, 120),
    note: str(body.note, 300),
    createdBy: adminName(admin),
  });
  await reconcileParty(party._id);
  const saved = await BillPayment.findById(payment._id).lean();
  const where = saved.allocations.length ? ` for ${saved.allocations.map((a) => a.billNumber).join(', ')}` : '';
  await logActivity({
    party: party._id,
    bill: bill?._id || saved.allocations[0]?.bill || null,
    payment: payment._id,
    type: 'PAYMENT_RECORDED',
    message: `${inr(amount)} received by ${METHOD_TEXT[body.method]}${saved.reference ? ` (${saved.reference})` : ''}${where} — receipt ${saved.receiptNumber}`,
    meta: { amount, method: body.method, reference: saved.reference, receiptNumber: saved.receiptNumber, date: dayKey(date), bills: saved.allocations.map((a) => a.billNumber), advance: saved.unallocated },
    actor: admin,
  });
  return saved;
};

const voidPayment = async (id, body = {}, admin) => {
  const payment = isId(String(id)) ? await BillPayment.findById(id) : null;
  if (!payment) throw new ApiError(404, 'Payment not found.');
  if (payment.status === 'VOID') return payment.toObject();
  const bills = payment.allocations.map((a) => a.billNumber);
  payment.status = 'VOID';
  payment.voidReason = str(body.reason, 300);
  payment.voidedAt = new Date();
  payment.voidedBy = adminName(admin);
  await payment.save();
  await reconcileParty(payment.party);
  await logActivity({
    party: payment.party,
    bill: payment.bill || payment.allocations[0]?.bill || null,
    payment: payment._id,
    type: 'PAYMENT_VOIDED',
    message: `Payment of ${inr(payment.amount)} (${payment.receiptNumber || METHOD_TEXT[payment.method]}) removed${payment.voidReason ? `: ${payment.voidReason}` : ''}`,
    meta: { amount: payment.amount, method: payment.method, receiptNumber: payment.receiptNumber, reason: payment.voidReason, bills },
    actor: admin,
  });
  return payment.toObject();
};

/* ─── Enquiries ─────────────────────────────────────────── */

const ENQUIRY_METHOD = { RAZORPAY_LINK: 'RAZORPAY', UPI: 'UPI', CASH: 'CASH', BANK: 'BANK', OTHER: 'OTHER' };
const PURPOSE = { ADVANCE: 'Advance', BALANCE: 'Balance', FULL: 'Full payment', OTHER: 'Payment' };

/** Copy an enquiry's received payments onto its bill (once each). */
const importEnquiryPayments = async (enquiry, bill) => {
  for (const p of enquiry.payments || []) {
    if (p.status !== 'PAID') continue;
    if (await BillPayment.exists({ sourceEnquiryPayment: String(p._id) })) continue;
    try {
      const saved = await createPaymentRecord({
        party: bill.party,
        bill: bill._id,
        date: parseDay(dayKey(p.paidAt || p.updatedAt || new Date())),
        amount: p.amount,
        method: ENQUIRY_METHOD[p.method] || 'OTHER',
        reference: p.razorpayPaymentId || p.reference || '',
        note: `${PURPOSE[p.purpose] || 'Payment'} for ${enquiry.enquiryNumber}`,
        sourceEnquiryPayment: String(p._id),
        createdBy: p.createdBy || 'System',
      });
      await logActivity({
        party: bill.party,
        bill: bill._id,
        payment: saved._id,
        type: 'PAYMENT_RECORDED',
        message: `${inr(saved.amount)} from order ${enquiry.enquiryNumber} (${METHOD_TEXT[saved.method]}) added to ${bill.billNumber} — receipt ${saved.receiptNumber}`,
        meta: { amount: saved.amount, method: saved.method, reference: saved.reference, receiptNumber: saved.receiptNumber, billNumber: bill.billNumber, enquiryNumber: enquiry.enquiryNumber, source: 'ENQUIRY' },
      });
    } catch (err) {
      if (err.code !== 11000) throw err; // already copied
    }
  }
};

/** Called when an enquiry payment is received: keep its bill (if any) up to date. */
const onEnquiryPaymentReceived = async (enquiry) => {
  const bill = await Bill.findOne({ enquiry: enquiry._id, status: 'ISSUED' }).sort({ createdAt: -1 });
  if (!bill) return;
  await importEnquiryPayments(enquiry, bill);
  await reconcileParty(bill.party);
};

/** Ready-made bill (customer + lines) from an enquiry, for the admin to check and save. */
const draftFromEnquiry = async (enquiryNumber) => {
  const e = await Enquiry.findOne({ enquiryNumber: String(enquiryNumber || '').toUpperCase() }).lean();
  if (!e) throw new ApiError(404, 'Enquiry not found.');
  const settings = await loadSettings();
  const defaultGstRate = billingOf(settings).defaultGstRate;
  const phone = String(e.phone || '').replace(/\D/g, '').slice(-10);
  const existing = phone ? await Party.find({ phone, isActive: true }).sort({ updatedAt: -1 }).limit(5).lean() : [];
  const productIds = (e.items || []).map((i) => i.product).filter(Boolean);
  const products = productIds.length ? await Product.find({ _id: { $in: productIds } }).select('hsnCode gstRate').lean() : [];
  const pInfo = new Map(products.map((p) => [String(p._id), p]));

  const items = (e.items || []).map((i) => {
    const p = pInfo.get(String(i.product)) || {};
    return { type: 'PRODUCT', product: i.product, description: i.customization ? `${i.name} — ${i.customization}`.slice(0, 300) : i.name, hsn: p.hsnCode || '', quantity: i.quantity, rate: i.listedPrice || 0, discount: 0, gstRate: p.gstRate || defaultGstRate };
  });
  const sg = e.signage || {};
  if (sg.width && sg.height) {
    items.push({ type: 'SQFT', description: `${sg.material || 'Hoarding / board'}`.slice(0, 300), width: sg.width, height: sg.height, pieces: sg.quantity || 1, rate: 0, discount: 0, gstRate: defaultGstRate, hsn: '' });
  }
  if (sg.needsInstallation) items.push({ type: 'CHARGE', description: 'Installation / fitting', quantity: 1, rate: 0, discount: 0, gstRate: defaultGstRate, hsn: '' });

  const bills = await Bill.find({ enquiry: e._id }).select('billNumber status grandTotal').lean();
  return {
    enquiryNumber: e.enquiryNumber,
    quotedAmount: e.quotedAmount,
    amountPaid: e.amountPaid || 0,
    existingBills: bills,
    parties: existing.map(({ _id, name, firmName, phone: ph, gstin, state }) => ({ _id, name, firmName, phone: ph, gstin, state })),
    newParty: { name: e.name, phone, email: e.email || '', city: e.city || '', pincode: e.pincode || '', addressLine1: sg.siteAddress || '' },
    items,
  };
};

/** Catalogue search for bill lines (with HSN and GST rate, no images). */
const searchProducts = async (q) => {
  const term = searchTerm(q);
  const filter = { isActive: true, ...(term ? { $or: [{ name: { $regex: term, $options: 'i' } }, { sku: { $regex: term, $options: 'i' } }] } : {}) };
  const rows = await Product.find(filter).select('name sku sellingPrice priceUnit hsnCode gstRate').sort({ updatedAt: -1 }).limit(10).lean();
  return rows.map((r) => ({ _id: r._id, name: r.name, sku: r.sku, rate: r.sellingPrice, priceUnit: r.priceUnit || 'PIECE', hsn: r.hsnCode || '', gstRate: r.gstRate || 0 }));
};

/* ─── Statements ────────────────────────────────────────── */

/** Ledger for a party between two dates: opening, bills, payments, running balance. */
const statement = async (partyId, query = {}) => {
  const party = await findParty(partyId);
  const def = fyRange();
  const range = rangeFrom(query);
  const from = range.from || def.from;
  const endOfToday = new Date(startOfToday().getTime() + DAY - 1);
  const to = new Date(Math.min((range.to || def.to).getTime(), endOfToday.getTime()));
  if (to < from) throw new ApiError(400, 'The end date is before the start date.');

  const [billsBefore, paidBefore, bills, payments] = await Promise.all([
    Bill.aggregate([{ $match: { party: party._id, status: 'ISSUED', billDate: { $lt: from } } }, { $group: { _id: null, s: { $sum: '$grandTotal' } } }]),
    BillPayment.aggregate([{ $match: { party: party._id, status: 'ACTIVE', date: { $lt: from } } }, { $group: { _id: null, s: { $sum: '$amount' } } }]),
    Bill.find({ party: party._id, status: 'ISSUED', billDate: { $gte: from, $lte: to } }).select('billNumber billDate grandTotal gst createdAt').lean(),
    BillPayment.find({ party: party._id, status: 'ACTIVE', date: { $gte: from, $lte: to } }).select('date amount method reference note createdAt allocations receiptNumber receiptToken gateway.method gateway.vpa').lean(),
  ]);
  const opening = r2((party.openingBalance || 0) + (billsBefore[0]?.s || 0) - (paidBefore[0]?.s || 0));
  const entries = [
    ...bills.map((b) => ({ kind: 'BILL', id: b._id, date: b.billDate, at: b.createdAt, ref: b.billNumber, description: b.gst ? 'Tax invoice' : 'Bill', debit: b.grandTotal, credit: 0 })),
    ...payments.map((p) => ({
      kind: 'PAYMENT',
      id: p._id,
      date: p.date,
      at: p.createdAt,
      ref: p.reference || '',
      method: p.method,
      receiptNumber: p.receiptNumber || '',
      receiptToken: p.receiptToken || '',
      description: [`Payment received (${METHOD_TEXT[p.method] || p.method})`, p.allocations?.length ? `for ${p.allocations.map((a) => a.billNumber).join(', ')}` : '', p.note].filter(Boolean).join(' · '),
      debit: 0,
      credit: p.amount,
    })),
  ].sort((a, b) => a.date - b.date || a.at - b.at);
  let running = opening;
  entries.forEach((e) => {
    running = r2(running + e.debit - e.credit);
    e.balance = running;
    delete e.at;
  });
  const debit = r2(entries.reduce((s, e) => s + e.debit, 0));
  const credit = r2(entries.reduce((s, e) => s + e.credit, 0));
  return {
    party: { _id: party._id, name: party.name, firmName: party.firmName, phone: party.phone, gstin: party.gstin, address: partyAddress(party) },
    from: dayKey(from),
    to: dayKey(to),
    opening,
    entries,
    totalBilled: debit,
    totalReceived: credit,
    closing: r2(opening + debit - credit),
  };
};

/* ─── Public share links ────────────────────────────────── */

const publicPaymentDetails = (settings) => {
  const b = billingOf(settings);
  return { upiId: b.upiId, bankName: b.bankName, accountName: b.accountName, accountNumber: b.accountNumber, ifsc: b.ifsc, branch: b.branch };
};

const tokenOk = (token) => typeof token === 'string' && /^[\w-]{20,40}$/.test(token);

/** Online payment (Razorpay) is offered when keys are set and the shop has not turned it off. */
const onlinePayEnabled = (settings) => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) && settings.billing?.onlinePay !== false;

const getPublicBill = async (token, { track = false } = {}) => {
  const found = tokenOk(token) ? await Bill.findOne({ shareToken: token }).select('_id').lean() : null;
  if (!found) throw new ApiError(404, 'This bill link is not valid.');
  const bill = await getBill(found._id);
  const settings = await loadSettings();
  if (track) await logView({ party: bill.party, bill: bill._id, type: 'BILL_VIEWED', message: `Customer opened bill ${bill.billNumber}`, meta: { billNumber: bill.billNumber } });
  const { createdBy, updatedBy, party, enquiry, payLinks, __v, ...rest } = bill; // eslint-disable-line no-unused-vars
  return {
    ...rest,
    payments: bill.payments.map(({ date, method, appliedHere, receiptNumber, receiptToken, gateway }) => ({ date, method, amount: appliedHere, receiptNumber, receiptToken, gatewayMethod: gateway?.method || '' })),
    pay: publicPaymentDetails(settings),
    onlinePay: onlinePayEnabled(settings) && bill.status === 'ISSUED' && bill.balance >= 1,
    storeName: brandOf(settings.storeName),
  };
};

const getPublicStatement = async (token, query = {}, { track = false } = {}) => {
  const party = tokenOk(token) ? await Party.findOne({ shareToken: token, isActive: true }).select('_id name firmName').lean() : null;
  if (!party) throw new ApiError(404, 'This statement link is not valid.');
  const settings = await loadSettings();
  if (track) await logView({ party: party._id, type: 'STATEMENT_VIEWED', message: `Customer opened the account statement`, meta: {} });
  const data = await statement(party._id, query);
  const totals = await totalsByParty([party._id]);
  const full = await Party.findById(party._id).lean();
  const t = totals.get(String(party._id)) || { billed: 0, paid: 0 };
  const { _id, ...p } = data.party; // eslint-disable-line no-unused-vars
  const currentBalance = r2((full.openingBalance || 0) + t.billed - t.paid);
  return { ...data, party: p, currentBalance, seller: sellerFrom(settings), pay: publicPaymentDetails(settings), onlinePay: onlinePayEnabled(settings) && currentBalance >= 1, storeName: brandOf(settings.storeName) };
};

/* ─── Receipts ──────────────────────────────────────────── */

const GATEWAY_METHOD = { upi: 'UPI', card: 'Card', netbanking: 'Net banking', wallet: 'Wallet', emi: 'EMI', paylater: 'Pay later' };

/** How a payment was made, in words: "Online (Razorpay) · UPI · name@okaxis". */
const paidVia = (p) => {
  const g = p.gateway;
  if (!g) return METHOD_TEXT[p.method] || p.method;
  const detail = g.vpa || (g.cardLast4 ? `${g.cardNetwork || 'Card'} •••• ${g.cardLast4}` : '') || g.bank || g.wallet || '';
  return ['Online (Razorpay)', GATEWAY_METHOD[g.method] || g.method, detail].filter(Boolean).join(' · ');
};

/** Everything shown on a payment receipt. */
const receiptData = async (paymentDoc, settings) => {
  const payment = await ensureReceipt(paymentDoc);
  const party = await Party.findById(payment.party).lean();
  const totals = await totalsByParty([payment.party]);
  const t = totals.get(String(payment.party)) || { billed: 0, paid: 0 };
  const bills = payment.allocations?.length ? await Bill.find({ _id: { $in: payment.allocations.map((a) => a.bill) } }).select('billNumber grandTotal balance shareToken').lean() : [];
  const billInfo = new Map(bills.map((b) => [String(b._id), b]));
  return {
    _id: payment._id,
    receiptNumber: payment.receiptNumber,
    receiptToken: payment.receiptToken,
    date: payment.date,
    amount: payment.amount,
    method: payment.method,
    paidVia: paidVia(payment),
    reference: payment.reference || '',
    razorpayPaymentId: payment.gateway?.paymentId || '',
    note: payment.note || '',
    status: payment.status,
    voidReason: payment.voidReason || '',
    allocations: (payment.allocations || []).map((a) => {
      const b = billInfo.get(String(a.bill));
      return { billNumber: a.billNumber, amount: a.amount, billTotal: b?.grandTotal ?? null, billBalance: b?.balance ?? null, billToken: b?.shareToken || '' };
    }),
    advance: payment.unallocated || 0,
    party: { name: party?.name || '', firmName: party?.firmName || '', phone: party?.phone || '', gstin: party?.gstin || '', address: party ? partyAddress(party) : '' },
    accountBalance: party ? r2((party.openingBalance || 0) + t.billed - t.paid) : 0,
    seller: sellerFrom(settings),
    storeName: brandOf(settings.storeName),
    createdAt: payment.createdAt,
  };
};

const getReceipt = async (paymentId) => {
  const payment = isId(String(paymentId)) ? await BillPayment.findById(paymentId).lean() : null;
  if (!payment) throw new ApiError(404, 'Payment not found.');
  return receiptData(payment, await loadSettings());
};

const getPublicReceipt = async (token, { track = false } = {}) => {
  const payment = tokenOk(token) ? await BillPayment.findOne({ receiptToken: token }).lean() : null;
  if (!payment) throw new ApiError(404, 'This receipt link is not valid.');
  if (track) await logView({ party: payment.party, payment: payment._id, type: 'RECEIPT_VIEWED', message: `Customer opened receipt ${payment.receiptNumber}`, meta: { receiptNumber: payment.receiptNumber } });
  const data = await receiptData(payment, await loadSettings());
  const { _id, ...rest } = data; // eslint-disable-line no-unused-vars
  return rest;
};

/* ─── Payments register (every payment received) ────────── */

const paymentFilter = (query = {}) => {
  const filter = {};
  if (query.status === 'VOID') filter.status = 'VOID';
  else if (query.status !== 'ALL') filter.status = 'ACTIVE';
  if (PAYMENT_METHODS.includes(query.method)) filter.method = query.method;
  if (isId(String(query.party || ''))) filter.party = new mongoose.Types.ObjectId(String(query.party));
  const { from, to } = rangeFrom(query);
  if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  return filter;
};

/** Search by receipt no., reference / UTR, Razorpay ID, bill number, or the customer's name / mobile. */
const paymentSearch = async (term) => {
  if (!term) return null;
  const digits = term.replace(/\D/g, '');
  const partyOr = [{ name: { $regex: term, $options: 'i' } }, { firmName: { $regex: term, $options: 'i' } }];
  if (digits.length >= 3) partyOr.push({ phone: { $regex: digits } });
  const parties = await Party.find({ $or: partyOr }).select('_id').limit(200).lean();
  return [
    { receiptNumber: { $regex: term, $options: 'i' } },
    { reference: { $regex: term, $options: 'i' } },
    { 'gateway.paymentId': { $regex: term, $options: 'i' } },
    { 'gateway.vpa': { $regex: term, $options: 'i' } },
    { 'allocations.billNumber': { $regex: term, $options: 'i' } },
    ...(parties.length ? [{ party: { $in: parties.map((p) => p._id) } }] : []),
  ];
};

const listPayments = async (query = {}) => {
  const filter = paymentFilter(query);
  const or = await paymentSearch(searchTerm(query.search));
  if (or) filter.$or = or;
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 25, maxLimit: 100 });
  const [rows, total, byMethod] = await Promise.all([
    BillPayment.find(filter).select('-__v').sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).populate('party', 'name firmName phone').lean(),
    BillPayment.countDocuments(filter),
    BillPayment.aggregate([{ $match: { ...filter, status: filter.status || 'ACTIVE' } }, { $group: { _id: '$method', amount: { $sum: '$amount' }, count: { $sum: 1 }, fee: { $sum: { $ifNull: ['$gateway.fee', 0] } } } }, { $sort: { amount: -1 } }]),
  ]);
  const amount = r2(byMethod.reduce((s2, m) => s2 + m.amount, 0));
  const fees = r2(byMethod.reduce((s2, m) => s2 + m.fee, 0));
  return {
    payments: rows.map((p) => ({ ...p, paidVia: paidVia(p) })),
    pagination: paginationMeta(total, page, limit),
    totals: { amount, count: byMethod.reduce((s2, m) => s2 + m.count, 0), fees, net: r2(amount - fees), byMethod: byMethod.map((m) => ({ method: m._id, amount: r2(m.amount), count: m.count, fee: r2(m.fee) })) },
  };
};

const exportPaymentsCsv = async (query = {}) => {
  const filter = paymentFilter(query);
  const or = await paymentSearch(searchTerm(query.search));
  if (or) filter.$or = or;
  const rows = await BillPayment.find(filter).sort({ date: 1, createdAt: 1 }).limit(20000).populate('party', 'name firmName phone gstin').lean();
  const head = ['Date', 'Receipt number', 'Customer', 'Firm', 'Mobile', 'Amount', 'Method', 'Paid via', 'Reference / UTR', 'Razorpay payment ID', 'Razorpay fee', 'Net amount', 'For bills', 'Advance', 'Note', 'Status', 'Removed reason', 'Recorded by', 'Recorded at (IST)'];
  const ist = (d) => (d ? new Date(new Date(d).getTime() + IST_OFFSET).toISOString().replace('T', ' ').slice(0, 16) : '');
  const lines = rows.map((p) => [
    dayKey(p.date),
    p.receiptNumber || '',
    p.party?.name,
    p.party?.firmName,
    p.party?.phone,
    p.amount,
    METHOD_TEXT[p.method] || p.method,
    paidVia(p),
    p.reference,
    p.gateway?.paymentId || '',
    p.gateway?.fee || 0,
    r2(p.amount - (p.gateway?.fee || 0)),
    (p.allocations || []).map((a) => `${a.billNumber} (${a.amount})`).join('; '),
    p.unallocated || 0,
    p.note,
    p.status === 'VOID' ? 'Removed' : 'Received',
    p.voidReason,
    p.createdBy,
    ist(p.createdAt),
  ]);
  return '\ufeff' + [head, ...lines].map((r) => r.map(csvCell).join(',')).join('\r\n');
};

/** upi://pay link for a QR code, or '' when there is nothing to pay or no UPI ID. */
const upiLink = (settings, amount, note) => {
  const { upiId } = billingOf(settings);
  if (!upiId || !(amount > 0)) return '';
  const name = sellerFrom(settings).name;
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(name)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
};

/* ─── CSV (sales register for the accountant) ───────────── */

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // never let a spreadsheet run a formula
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const exportBillsCsv = async (query = {}) => {
  const bills = await Bill.find(billFilter(query)).sort({ billDate: 1, billNumber: 1 }).limit(20000).lean();
  const head = ['Bill date', 'Bill number', 'Type', 'Status', 'Customer', 'Firm', 'Mobile', 'Customer GSTIN', 'Place of supply', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total tax', 'Round off', 'Bill total', 'Paid', 'Balance', 'Payment status', 'Enquiry'];
  const rows = bills.map((b) => [
    dayKey(b.billDate),
    b.billNumber,
    b.gst ? 'Tax invoice' : 'Bill of supply',
    b.status === 'CANCELLED' ? 'Cancelled' : 'Issued',
    b.partySnapshot?.name,
    b.partySnapshot?.firmName,
    b.partySnapshot?.phone,
    b.partySnapshot?.gstin,
    b.placeOfSupply,
    b.status === 'CANCELLED' ? 0 : b.taxableValue,
    b.status === 'CANCELLED' ? 0 : b.cgst,
    b.status === 'CANCELLED' ? 0 : b.sgst,
    b.status === 'CANCELLED' ? 0 : b.igst,
    b.status === 'CANCELLED' ? 0 : b.totalTax,
    b.status === 'CANCELLED' ? 0 : b.roundOff,
    b.status === 'CANCELLED' ? 0 : b.grandTotal,
    b.amountPaid,
    b.balance,
    b.status === 'CANCELLED' ? '' : b.paymentStatus,
    b.enquiryNumber,
  ]);
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
};

module.exports = {
  // parties
  createParty,
  updateParty,
  listParties,
  searchParties,
  getParty,
  statement,
  // bills
  createBill,
  updateBill,
  cancelBill,
  getBill,
  listBills,
  summary,
  exportBillsCsv,
  draftFromEnquiry,
  searchProducts,
  // payments
  recordPayment,
  voidPayment,
  onEnquiryPaymentReceived,
  listPayments,
  exportPaymentsCsv,
  getReceipt,
  createPaymentRecord,
  findBill,
  findParty,
  totalsByParty,
  METHOD_TEXT,
  inr,
  newToken,
  startOfToday,
  // public
  getPublicBill,
  getPublicStatement,
  getPublicReceipt,
  onlinePayEnabled,
  tokenOk,
  upiLink,
  loadSettings,
  sellerFrom,
  billingOf,
  // for tests
  computeBill,
  financialYear,
  reconcileParty,
  dayKey,
  parseDay,
};
