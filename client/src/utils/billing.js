import { formatINR } from './format';
import { customerWhatsappLink } from './enquiry';

/**
 * Bill maths shown live in the bill form. The server repeats the same calculation and its
 * numbers are the ones saved, so this only has to match it, not be trusted.
 */
/** ₹1,234 or ₹757.80 (money on bills always shows paise when there are any). */
const inrFmt2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (v) => { const n = Number(v) || 0; return Number.isInteger(Math.round(n * 100) / 100) ? formatINR(n) : inrFmt2.format(n); };

export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const GST_RATES = [0, 5, 12, 18, 28];

export const LINE_TYPES = [
  ['PRODUCT', 'Product'],
  ['SQFT', 'Board (sq.ft)'],
  ['CHARGE', 'Charge'],
];
export const DEFAULT_UNIT = { PRODUCT: 'pcs', SQFT: 'sq.ft', CHARGE: 'job' };

export const PAY_METHODS = [
  ['CASH', 'Cash'],
  ['UPI', 'UPI'],
  ['BANK', 'Bank transfer'],
  ['CHEQUE', 'Cheque'],
  ['CARD', 'Card'],
  ['RAZORPAY', 'Online (Razorpay)'],
  ['OTHER', 'Other'],
];
export const METHOD_LABEL = Object.fromEntries(PAY_METHODS);

export const PAYMENT_STATUS = {
  UNPAID: ['Unpaid', 'danger'],
  PARTIAL: ['Part paid', 'warning'],
  PAID: ['Paid', 'success'],
  CANCELLED: ['Cancelled', 'info'],
};

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

/** Quantity of a line: sq.ft lines are width × height × pieces. */
export const lineQuantity = (l) => {
  if (l.type === 'SQFT') {
    const w = num(l.width);
    const h = num(l.height);
    const p = l.pieces === '' || l.pieces == null ? 1 : num(l.pieces);
    return w > 0 && h > 0 && p > 0 ? r2(w * h * p) : 0;
  }
  const q = num(l.quantity);
  return q > 0 ? r2(q) : 0;
};

export const computeBill = (lines, { gst, priceMode = 'EXCLUSIVE', interState = false }) => {
  const items = lines.map((l) => {
    const quantity = lineQuantity(l);
    const rate = num(l.rate) || 0;
    const discount = num(l.discount) || 0;
    const gstRate = gst ? num(l.gstRate) || 0 : 0;
    const amount = r2(quantity * rate - discount);
    let taxable = amount;
    let tax = 0;
    if (gst && gstRate > 0) {
      if (priceMode === 'INCLUSIVE') {
        taxable = r2((amount * 100) / (100 + gstRate));
        tax = r2(amount - taxable);
      } else tax = r2((amount * gstRate) / 100);
    }
    const cgst = gst && !interState ? r2(tax / 2) : 0;
    const sgst = gst && !interState ? r2(tax - cgst) : 0;
    const igst = gst && interState ? tax : 0;
    return { quantity, amount, taxableValue: taxable, cgst, sgst, igst, total: r2(taxable + tax) };
  });
  const sum = (k) => r2(items.reduce((s, x) => s + x[k], 0));
  const exact = sum('total');
  const grandTotal = Math.round(exact);
  return { items, subtotal: sum('amount'), taxableValue: sum('taxableValue'), cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'), totalTax: r2(sum('cgst') + sum('sgst') + sum('igst')), roundOff: r2(grandTotal - exact), grandTotal };
};

/** Today as YYYY-MM-DD in India. */
export const todayKey = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
export const dayKeyOf = (date) => (date ? new Date(new Date(date).getTime() + 330 * 60000).toISOString().slice(0, 10) : '');

/** Financial year (April–March) around a date, as { from, to } YYYY-MM-DD strings. */
export const fyOf = (key = todayKey()) => {
  const [y, m] = key.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return { from: `${start}-04-01`, to: `${start + 1}-03-31`, label: `${String(start).slice(-2)}-${String(start + 1).slice(-2)}` };
};

export const billTitle = (bill) => (bill.gst ? 'Tax invoice' : bill.seller?.gstin ? 'Bill of supply' : 'Bill');

export const billLink = (bill) => `${window.location.origin}/bill/${bill.shareToken}`;
export const statementLink = (party) => `${window.location.origin}/statement/${party.shareToken}`;

/** WhatsApp message with the bill link, ready to send to the customer. */
export const billWhatsapp = (bill, storeName = 'Print-N-Gift') => {
  const who = bill.partySnapshot?.name || '';
  const lines = [
    `Namaste ${who},`,
    `Your bill ${bill.billNumber} from ${storeName} is ready.`,
    `Total: ${formatINR(bill.grandTotal)}`,
    bill.status !== 'CANCELLED' && bill.balance > 0 && bill.amountPaid > 0 ? `Paid: ${formatINR(bill.amountPaid)} · Balance: ${formatINR(bill.balance)}` : '',
    bill.status !== 'CANCELLED' && bill.balance <= 0 ? 'Fully paid — thank you!' : '',
    `View / download: ${billLink(bill)}`,
  ].filter(Boolean);
  return customerWhatsappLink(bill.partySnapshot?.phone, lines.join('\n'));
};

export const reminderWhatsapp = (party, storeName = 'Print-N-Gift') =>
  customerWhatsappLink(
    party.phone,
    [`Namaste ${party.name},`, `This is a reminder from ${storeName}: ${formatINR(party.balance)} is due on your account.`, `Statement: ${statementLink(party)}`, 'Thank you!'].join('\n')
  );

export const statementWhatsapp = (party, storeName = 'Print-N-Gift') =>
  customerWhatsappLink(party.phone, [`Namaste ${party.name},`, `Your account statement from ${storeName}:`, statementLink(party), party.balance > 0 ? `Balance due: ${formatINR(party.balance)}` : ''].filter(Boolean).join('\n'));

export const receiptLink = (payment) => `${window.location.origin}/receipt/${payment.receiptToken}`;

/** WhatsApp message with a payment receipt. */
export const receiptWhatsapp = (payment, party, storeName = 'Print-N-Gift') =>
  customerWhatsappLink(
    party?.phone,
    [`Namaste ${party?.name || ''},`, `We received ${formatINR(payment.amount)} — thank you!`, `Receipt ${payment.receiptNumber} from ${storeName}:`, receiptLink(payment)].join('\n')
  );

/** WhatsApp message with an online payment link (Razorpay). */
export const payLinkWhatsapp = ({ phone, name, amount, url, billNumber }, storeName = 'Print-N-Gift') =>
  customerWhatsappLink(
    phone,
    [`Namaste ${name || ''},`, billNumber ? `Please pay ${formatINR(amount)} for bill ${billNumber} from ${storeName}.` : `Please pay ${formatINR(amount)} to ${storeName}.`, `Pay online (UPI / card / net banking): ${url}`, 'Thank you!'].join('\n')
  );

const GATEWAY_METHOD = { upi: 'UPI', card: 'Card', netbanking: 'Net banking', wallet: 'Wallet', emi: 'EMI', paylater: 'Pay later' };
/** "UPI · name@okaxis" for an online payment, or the method name. */
export const paidViaText = (p) => {
  const g = p.gateway;
  if (!g) return METHOD_LABEL[p.method] || p.method;
  const detail = g.vpa || (g.cardLast4 ? `${g.cardNetwork || 'Card'} •••• ${g.cardLast4}` : '') || g.bank || g.wallet || '';
  return ['Online', GATEWAY_METHOD[g.method] || g.method, detail].filter(Boolean).join(' · ');
};

/** True when a bill's due date has passed and money is still owed. */
export const isOverdue = (bill) => bill.status !== 'CANCELLED' && bill.balance > 0 && bill.dueDate && dayKeyOf(bill.dueDate) < todayKey();

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    return false;
  }
};

export const GST_STATE_CODES = {
  'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', Punjab: '03', Chandigarh: '04', Uttarakhand: '05', Haryana: '06', Delhi: '07',
  Rajasthan: '08', 'Uttar Pradesh': '09', Bihar: '10', Sikkim: '11', 'Arunachal Pradesh': '12', Nagaland: '13', Manipur: '14',
  Mizoram: '15', Tripura: '16', Meghalaya: '17', Assam: '18', 'West Bengal': '19', Jharkhand: '20', Odisha: '21', Chhattisgarh: '22',
  'Madhya Pradesh': '23', Gujarat: '24', 'Dadra and Nagar Haveli and Daman and Diu': '26', Maharashtra: '27', Karnataka: '29', Goa: '30',
  Lakshadweep: '31', Kerala: '32', 'Tamil Nadu': '33', Puducherry: '34', 'Andaman and Nicobar Islands': '35', Telangana: '36',
  'Andhra Pradesh': '37', Ladakh: '38',
};
export const stateCodeOf = (state) => GST_STATE_CODES[Object.keys(GST_STATE_CODES).find((s) => s.toLowerCase() === String(state || '').trim().toLowerCase())] || '';
