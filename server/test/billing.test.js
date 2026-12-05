const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const billing = require('../src/services/billingService');

let admin;
let customer;
const FY = billing.financialYear(new Date());
const today = billing.dayKey(new Date());

before(async () => {
  await h.start();
  admin = await h.createUser({ role: 'admin' });
  customer = await h.createUser();
});
after(h.stop);

const A = (method, path, body) => h.api(method, `/api/admin/billing${path}`, { token: admin.token, body });
const ok = (res, status = 200) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  return res.body.data;
};
const setSeller = (extra = {}) =>
  h.api('PATCH', '/api/admin/settings', {
    token: admin.token,
    body: {
      legalBusinessName: 'Print-N-Gift',
      stateName: 'Madhya Pradesh',
      stateCode: '23',
      businessAddress: { addressLine1: 'LG-23, 18 Trade Center', city: 'Indore', state: 'Madhya Pradesh', stateCode: '23', pincode: '452001' },
      billing: { upiId: 'printngift@okhdfcbank', accountNumber: '1234567890', ifsc: 'HDFC0001234', bankName: 'HDFC Bank' },
      ...extra,
    },
  });
let phoneSeq = 0;
const newParty = async (extra = {}) => {
  phoneSeq += 1;
  return ok(await A('POST', '/parties', { name: `Party ${phoneSeq}`, phone: `98260${String(10000 + phoneSeq).slice(-5)}`, state: 'Madhya Pradesh', ...extra }), 201);
};
const line = (rate, extra = {}) => ({ type: 'PRODUCT', description: 'Photo mug', quantity: 1, rate, gstRate: 18, ...extra });

describe('Bill maths', () => {
  test('GST added on top, within the state: CGST + SGST', () => {
    const r = billing.computeBill([{ quantity: 2, rate: 100, discount: 0, gstRate: 18 }], { gst: true, interState: false });
    assert.equal(r.taxableValue, 200);
    assert.equal(r.cgst, 18);
    assert.equal(r.sgst, 18);
    assert.equal(r.igst, 0);
    assert.equal(r.grandTotal, 236);
  });

  test('rates that include GST are split back into taxable value and tax', () => {
    const r = billing.computeBill([{ quantity: 1, rate: 118, discount: 0, gstRate: 18 }], { gst: true, priceMode: 'INCLUSIVE', interState: false });
    assert.equal(r.taxableValue, 100);
    assert.equal(r.totalTax, 18);
    assert.equal(r.grandTotal, 118);
  });

  test('another state pays IGST; totals round to the rupee', () => {
    const r = billing.computeBill([{ quantity: 3, rate: 33.33, discount: 0, gstRate: 5 }], { gst: true, interState: true });
    assert.equal(r.igst, 5);
    assert.equal(r.cgst, 0);
    assert.equal(r.grandTotal, 105);
    assert.equal(r.roundOff, 0.01);
  });

  test('without GST nothing is added', () => {
    const r = billing.computeBill([{ quantity: 400, rate: 18, discount: 200, gstRate: 0 }], { gst: false });
    assert.equal(r.grandTotal, 7000);
    assert.equal(r.totalTax, 0);
  });

  test('financial year runs April to March', () => {
    assert.equal(billing.financialYear(billing.parseDay('2026-03-31')), '25-26');
    assert.equal(billing.financialYear(billing.parseDay('2026-04-01')), '26-27');
  });
});

describe('Bills', () => {
  test('only admins can use billing', async () => {
    const res = await h.api('GET', '/api/admin/billing/bills', { token: customer.token });
    assert.equal(res.status, 403);
  });

  test('GST bills need the shop GSTIN first', async () => {
    await setSeller({ gstin: '' });
    const party = await newParty();
    const res = await A('POST', '/bills', { party: party._id, gst: true, items: [line(100)] });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /GSTIN/);
  });

  test('numbers run in order per series and financial year; hoarding lines use square feet', async () => {
    ok(await setSeller({ gstin: '23ABCDE1234F1Z5' }));
    const party = await newParty({ gstin: '23AAACP1234Q1Z1' });

    const b1 = ok(await A('POST', '/bills', { party: party._id, gst: true, billDate: today, items: [line(100, { quantity: 2 })] }), 201);
    assert.equal(b1.billNumber, `PNG/${FY}/0001`);
    assert.equal(b1.grandTotal, 236);
    assert.equal(b1.cgst, 18);
    assert.equal(b1.interState, false);
    assert.equal(b1.paymentStatus, 'UNPAID');
    assert.equal(b1.seller.gstin, '23ABCDE1234F1Z5');

    const b2 = ok(
      await A('POST', '/bills', {
        party: party._id,
        gst: true,
        items: [
          { type: 'SQFT', description: 'Flex hoarding', width: 20, height: 10, pieces: 2, rate: 18, gstRate: 18 },
          { type: 'CHARGE', description: 'Fitting', quantity: 1, rate: 1000, gstRate: 18 },
        ],
      }),
      201
    );
    assert.equal(b2.billNumber, `PNG/${FY}/0002`);
    assert.equal(b2.items[0].quantity, 400);
    assert.equal(b2.items[0].unit, 'sq.ft');
    assert.equal(b2.grandTotal, Math.round((400 * 18 + 1000) * 1.18));

    const plain = ok(await A('POST', '/bills', { party: party._id, gst: false, items: [line(500)] }), 201);
    assert.equal(plain.billNumber, `PNGB/${FY}/0001`);
    assert.equal(plain.totalTax, 0);
    assert.equal(plain.grandTotal, 500);
  });

  test('a customer in another state is charged IGST', async () => {
    const party = await newParty({ state: 'Maharashtra' });
    const b = ok(await A('POST', '/bills', { party: party._id, gst: true, items: [line(1000)] }), 201);
    assert.equal(b.interState, true);
    assert.equal(b.igst, 180);
    assert.equal(b.cgst, 0);
    assert.match(b.placeOfSupply, /Maharashtra \(27\)/);
  });

  test('paid at the counter: bill and payment in one step', async () => {
    const b = ok(await A('POST', '/bills', { newParty: { name: 'Walk-in Ramesh', phone: '9893012345' }, gst: false, items: [line(750)], payNow: { amount: 750, method: 'CASH' } }), 201);
    assert.equal(b.paymentStatus, 'PAID');
    assert.equal(b.balance, 0);
    assert.equal(b.payments.length, 1);
    // The same name + mobile reuses the saved customer.
    const again = ok(await A('POST', '/bills', { newParty: { name: 'walk-in ramesh', phone: '9893012345' }, gst: false, items: [line(100)] }), 201);
    assert.equal(String(again.party), String(b.party));
  });

  test('bad lines are refused with a clear message', async () => {
    const party = await newParty();
    const res = await A('POST', '/bills', { party: party._id, gst: false, items: [{ type: 'SQFT', description: 'Board', width: 0, height: 5, rate: 10 }] });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /Line 1/);
    const empty = await A('POST', '/bills', { party: party._id, gst: false, items: [] });
    assert.equal(empty.status, 400);
  });

  test('editing recalculates; switching GST type is refused; cancelled bills keep their number', async () => {
    const party = await newParty();
    const b = ok(await A('POST', '/bills', { party: party._id, gst: true, items: [line(100)] }), 201);
    const edited = ok(await A('PATCH', `/bills/${b._id}`, { items: [line(200, { quantity: 3 })] }));
    assert.equal(edited.billNumber, b.billNumber);
    assert.equal(edited.grandTotal, 708);
    assert.equal((await A('PATCH', `/bills/${b._id}`, { gst: false })).status, 400);

    const cancelled = ok(await A('POST', `/bills/${b._id}/cancel`, { reason: 'Wrong rate' }));
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal(cancelled.billNumber, b.billNumber);
    assert.equal((await A('PATCH', `/bills/${b._id}`, { notes: 'x' })).status, 400);
  });
});

describe('Customer accounts (khata)', () => {
  test('payments on account clear the opening balance, then the oldest bills; statement adds up', async () => {
    const party = await newParty({ openingBalance: 500 });
    const b1 = ok(await A('POST', '/bills', { party: party._id, gst: false, billDate: today, items: [line(1000)] }), 201);
    const b2 = ok(await A('POST', '/bills', { party: party._id, gst: false, billDate: today, items: [line(2000)] }), 201);
    ok(await A('POST', '/payments', { party: party._id, amount: 2000, method: 'UPI', reference: 'UTR123' }), 201);

    const one = ok(await A('GET', `/bills/${b1._id}`));
    const two = ok(await A('GET', `/bills/${b2._id}`));
    assert.equal(one.paymentStatus, 'PAID');
    assert.equal(two.paymentStatus, 'PARTIAL');
    assert.equal(two.balance, 1500);

    const detail = ok(await A('GET', `/parties/${party._id}`));
    assert.equal(detail.balance, 1500);

    const st = ok(await A('GET', `/parties/${party._id}/statement`));
    assert.equal(st.opening, 500);
    assert.equal(st.totalBilled, 3000);
    assert.equal(st.totalReceived, 2000);
    assert.equal(st.closing, 1500);
    assert.equal(st.entries.at(-1).balance, 1500);

    const dues = await A('GET', '/parties?dues=1');
    assert.ok(dues.body.data.some((p) => String(p._id) === String(party._id)));
    assert.ok(dues.body.summary.receivable >= 1500);
  });

  test('extra paid on a bill goes to other bills, then stays as advance; voiding undoes it', async () => {
    const party = await newParty();
    const b1 = ok(await A('POST', '/bills', { party: party._id, gst: false, items: [line(1000)] }), 201);
    const b2 = ok(await A('POST', '/bills', { party: party._id, gst: false, items: [line(300)] }), 201);
    const pay = ok(await A('POST', '/payments', { bill: b2._id, amount: 1500, method: 'CASH' }), 201);
    assert.equal(pay.unallocated, 200);
    assert.equal(ok(await A('GET', `/bills/${b1._id}`)).paymentStatus, 'PAID');
    assert.equal(ok(await A('GET', `/parties/${party._id}`)).balance, -200);

    // A new bill uses the advance.
    const b3 = ok(await A('POST', '/bills', { party: party._id, gst: false, items: [line(500)] }), 201);
    assert.equal(b3.amountPaid, 200);
    assert.equal(b3.paymentStatus, 'PARTIAL');

    ok(await A('POST', `/payments/${pay._id}/void`, { reason: 'Entered twice' }));
    assert.equal(ok(await A('GET', `/bills/${b1._id}`)).paymentStatus, 'UNPAID');
    assert.equal(ok(await A('GET', `/parties/${party._id}`)).balance, 1800);
  });

  test('cancelling a paid bill turns its payment into an advance', async () => {
    const party = await newParty();
    const b = ok(await A('POST', '/bills', { party: party._id, gst: false, items: [line(400)], payNow: { amount: 400, method: 'UPI' } }), 201);
    ok(await A('POST', `/bills/${b._id}/cancel`, {}));
    assert.equal(ok(await A('GET', `/parties/${party._id}`)).balance, -400);
  });

  test('validation: mobile number and GSTIN', async () => {
    assert.equal((await A('POST', '/parties', { name: 'Bad', phone: '12345' })).status, 400);
    assert.equal((await A('POST', '/parties', { name: 'Bad', gstin: 'XYZ' })).status, 400);
    const p = ok(await A('POST', '/parties', { name: 'From GSTIN', gstin: '27AAACP1234Q1Z1' }), 201);
    assert.equal(p.state, 'Maharashtra');
    assert.equal(p.stateCode, '27');
  });
});

describe('Enquiries, share links and exports', () => {
  test('a bill made from an enquiry picks up its payments, now and later', async () => {
    const product = await h.createProduct({ hsnCode: '6912', gstRate: 12 });
    const created = await h.api('POST', '/api/enquiries', { body: { name: 'Mug Buyer', phone: '9826011111', items: [{ productId: String(product._id), quantity: 10 }] } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const number = created.body.data.enquiryNumber;
    const adv = await h.api('POST', `/api/admin/enquiries/${number}/payments`, { token: admin.token, body: { amount: 1000, method: 'UPI', purpose: 'ADVANCE' } });
    assert.equal(adv.status, 200, JSON.stringify(adv.body));

    const draft = ok(await A('GET', `/draft/enquiry/${number}`));
    assert.equal(draft.items.length, 1);
    assert.equal(draft.items[0].hsn, '6912');
    assert.equal(draft.items[0].gstRate, 12);
    assert.equal(draft.newParty.phone, '9826011111');

    const bill = ok(await A('POST', '/bills', { enquiryNumber: number, newParty: draft.newParty, gst: false, items: draft.items.map((i) => ({ ...i, rate: 300 })) }), 201);
    assert.equal(bill.enquiryNumber, number);
    assert.equal(bill.grandTotal, 3000);
    assert.equal(bill.amountPaid, 1000);

    await h.api('POST', `/api/admin/enquiries/${number}/payments`, { token: admin.token, body: { amount: 2000, method: 'CASH', purpose: 'BALANCE' } });
    const after = ok(await A('GET', `/bills/${bill._id}`));
    assert.equal(after.paymentStatus, 'PAID');

    const linked = await A('GET', `/bills?enquiry=${number}`);
    assert.equal(linked.body.data.length, 1);
  });

  test('share links work without login and hide internal details; PDF and UPI QR', async () => {
    const party = await newParty();
    const b = ok(await A('POST', '/bills', { party: party._id, gst: true, items: [line(1000)] }), 201);

    const pub = await h.api('GET', `/api/billing/bills/${b.shareToken}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.data.billNumber, b.billNumber);
    assert.equal(pub.body.data.createdBy, undefined);
    assert.equal(pub.body.data.party, undefined);
    assert.equal(pub.body.data.pay.upiId, 'printngift@okhdfcbank');
    assert.equal((await h.api('GET', '/api/billing/bills/not-a-real-token-1234567890')).status, 404);

    const pdf = await fetch(`${h.baseUrl()}/api/billing/bills/${b.shareToken}/pdf`);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');

    const qr = await fetch(`${h.baseUrl()}/api/billing/bills/${b.shareToken}/upi.svg`);
    assert.equal(qr.status, 200);
    assert.match(await qr.text(), /<svg/);

    const p = ok(await A('GET', `/parties/${party._id}`));
    const st = await h.api('GET', `/api/billing/statements/${p.shareToken}`);
    assert.equal(st.status, 200);
    assert.equal(st.body.data.currentBalance, 1180);
    assert.equal(st.body.data.party._id, undefined);
  });

  test('sales register CSV, list totals and the summary', async () => {
    const csv = await fetch(`${h.baseUrl()}/api/admin/billing/bills/export?gst=yes`, { headers: { Authorization: `Bearer ${admin.token}` } });
    assert.equal(csv.status, 200);
    const text = await csv.text();
    assert.match(text, /Bill number/);
    assert.match(text, new RegExp(`PNG/${FY}/0001`));

    const list = await A('GET', '/bills?gst=yes');
    assert.ok(list.body.totals.billed > 0);
    assert.ok(list.body.summary.gst.some((g) => g.rate === 18));

    const s = ok(await A('GET', '/summary'));
    assert.ok(s.monthBilled > 0);
    assert.ok(s.receivable > 0);
    assert.equal(s.financialYear, FY);
  });
});
