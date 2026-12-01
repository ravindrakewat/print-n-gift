const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const h = require('./helpers');

let admin;
before(async () => {
  await h.start();
  admin = await h.createUser({ role: 'admin' });
});
after(h.stop);

const newEnquiry = async (token) => {
  const product = await h.createProduct();
  const res = await h.api('POST', '/api/enquiries', {
    token,
    body: { name: 'Pay Customer', phone: '9876501234', email: 'pay@example.com', items: [{ productId: String(product._id), quantity: 10 }] },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.enquiryNumber;
};

const callbackSignature = (linkId, ref, status, paymentId) =>
  crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${linkId}|${ref}|${status}|${paymentId}`).digest('hex');

describe('Enquiry payments', () => {
  test('admin sends an advance link; the signed return from Razorpay marks it paid and confirms the order', async () => {
    const customer = await h.createUser();
    const number = await newEnquiry(customer.token);
    await h.api('PATCH', `/api/admin/enquiries/${number}`, { token: admin.token, body: { status: 'QUOTED', quotedAmount: 3000 } });

    const res = await h.api('POST', `/api/admin/enquiries/${number}/payment-links`, { token: admin.token, body: { amount: 1500, purpose: 'ADVANCE' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const link = res.body.data.payments[0];
    assert.equal(link.status, 'PENDING');
    assert.match(link.shortUrl, /^https:\/\/rzp\.io\//);
    const sent = h.fakeLinks.get(link.razorpayLinkId).body;
    assert.equal(sent.amount, 150000, 'amount is sent in paise');
    assert.equal(sent.customer.contact, '+919876501234');

    // The customer sees a payable link in their enquiry.
    const mine = await h.api('GET', `/api/enquiries/mine/${number}`, { token: customer.token });
    assert.equal(mine.body.data.payments[0].payUrl, link.shortUrl);
    assert.equal(mine.body.data.balanceDue, 3000);

    // A forged callback is rejected.
    const forged = await h.api('POST', '/api/enquiries/payment-callback', {
      body: { razorpay_payment_link_id: link.razorpayLinkId, razorpay_payment_link_reference_id: link.referenceId, razorpay_payment_link_status: 'paid', razorpay_payment_id: 'pay_x', razorpay_signature: 'f'.repeat(64) },
    });
    assert.equal(forged.status, 400);

    const paid = h.payFakeLink(link.razorpayLinkId);
    const payId = paid.payments[0].payment_id;
    const cb = await h.api('POST', '/api/enquiries/payment-callback', {
      body: {
        razorpay_payment_link_id: link.razorpayLinkId,
        razorpay_payment_link_reference_id: link.referenceId,
        razorpay_payment_link_status: 'paid',
        razorpay_payment_id: payId,
        razorpay_signature: callbackSignature(link.razorpayLinkId, link.referenceId, 'paid', payId),
      },
    });
    assert.equal(cb.status, 200, JSON.stringify(cb.body));
    assert.equal(cb.body.data.status, 'PAID');
    assert.equal(cb.body.data.amountPaid, 1500);

    const detail = await h.api('GET', `/api/admin/enquiries/${number}`, { token: admin.token });
    assert.equal(detail.body.data.status, 'CONFIRMED', 'first payment confirms the order');
    assert.equal(detail.body.data.amountPaid, 1500);
    assert.equal(detail.body.data.payments[0].razorpayPaymentId, payId);

    const after = await h.api('GET', `/api/enquiries/mine/${number}`, { token: customer.token });
    assert.equal(after.body.data.balanceDue, 1500);
    assert.equal(after.body.data.payments[0].payUrl, '', 'a paid link is no longer offered');
    const notes = await h.api('GET', '/api/notifications', { token: customer.token });
    assert.match(JSON.stringify(notes.body), /Payment received/);
  });

  test('the payment_link.paid webhook records the payment once, however often it is delivered', async () => {
    const number = await newEnquiry();
    const res = await h.api('POST', `/api/admin/enquiries/${number}/payment-links`, { token: admin.token, body: { amount: 999, purpose: 'FULL' } });
    const link = res.body.data.payments[0];
    const event = {
      event: 'payment_link.paid',
      payload: {
        payment_link: { entity: { id: link.razorpayLinkId, amount: 99900, amount_paid: 99900, status: 'paid' } },
        payment: { entity: { id: 'pay_webhook_1', amount: 99900, currency: 'INR' } },
      },
    };
    const first = await h.sendWebhook(event);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const second = await h.sendWebhook(event); // Razorpay retry with a new event id
    assert.equal(second.status, 200);

    const detail = await h.api('GET', `/api/admin/enquiries/${number}`, { token: admin.token });
    assert.equal(detail.body.data.amountPaid, 999, 'paid exactly once');
    assert.equal(detail.body.data.quotedAmount, 999, 'a full-payment link sets the quote when none was given');
    assert.equal(detail.body.data.timeline.filter((t) => /Full payment received/.test(t.note)).length, 1);
  });

  test('admin can refresh link status, record UPI/cash payments and cancel unpaid links', async () => {
    const number = await newEnquiry();
    await h.api('PATCH', `/api/admin/enquiries/${number}`, { token: admin.token, body: { quotedAmount: 5000 } });

    const manual = await h.api('POST', `/api/admin/enquiries/${number}/payments`, { token: admin.token, body: { amount: 2000, method: 'UPI', purpose: 'ADVANCE', reference: 'UTR123' } });
    assert.equal(manual.status, 200, JSON.stringify(manual.body));
    assert.equal(manual.body.data.amountPaid, 2000);
    assert.equal(manual.body.data.status, 'CONFIRMED');

    const badMethod = await h.api('POST', `/api/admin/enquiries/${number}/payments`, { token: admin.token, body: { amount: 10, method: 'BITCOIN' } });
    assert.equal(badMethod.status, 400);
    const badAmount = await h.api('POST', `/api/admin/enquiries/${number}/payment-links`, { token: admin.token, body: { amount: -5 } });
    assert.equal(badAmount.status, 400);

    const linkRes = await h.api('POST', `/api/admin/enquiries/${number}/payment-links`, { token: admin.token, body: { amount: 3000, purpose: 'BALANCE' } });
    const link = linkRes.body.data.payments.find((p) => p.method === 'RAZORPAY_LINK');
    h.payFakeLink(link.razorpayLinkId);
    const synced = await h.api('POST', `/api/admin/enquiries/${number}/payments/sync`, { token: admin.token });
    assert.equal(synced.body.data.amountPaid, 5000, 'refresh picks up a payment the webhook missed');

    const another = await h.api('POST', `/api/admin/enquiries/${number}/payment-links`, { token: admin.token, body: { amount: 100, purpose: 'OTHER' } });
    const pending = another.body.data.payments.find((p) => p.status === 'PENDING');
    const cancelled = await h.api('POST', `/api/admin/enquiries/${number}/payments/${pending._id}/cancel`, { token: admin.token });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(cancelled.body.data.payments.find((p) => p._id === pending._id).status, 'CANCELLED');
  });

  test('payment history lists every payment with totals, filters, IST "today" and a CSV export', async () => {
    const number = await newEnquiry();
    await h.api('POST', `/api/admin/enquiries/${number}/payments`, { token: admin.token, body: { amount: 700, method: 'CASH', reference: '=HYPERLINK("x")' } });
    await h.api('POST', `/api/admin/enquiries/${number}/payment-links`, { token: admin.token, body: { amount: 300, purpose: 'BALANCE' } });

    const all = await h.api('GET', '/api/admin/enquiry-payments?status=ALL&search=' + number, { token: admin.token });
    assert.equal(all.status, 200, JSON.stringify(all.body));
    assert.equal(all.body.data.length, 2);
    assert.equal(all.body.totals.PAID.amount, 700);
    assert.equal(all.body.totals.PENDING.amount, 300);
    assert.ok(all.body.summary.today >= 700, 'today includes the cash payment');
    assert.ok(all.body.summary.pending >= 300);

    const paidOnly = await h.api('GET', `/api/admin/enquiry-payments?search=${number}`, { token: admin.token });
    assert.equal(paidOnly.body.data.length, 1, 'default view shows received payments');
    const cash = await h.api('GET', `/api/admin/enquiry-payments?method=CASH&search=${number}`, { token: admin.token });
    assert.equal(cash.body.byMethod[0].method, 'CASH');
    const future = await h.api('GET', `/api/admin/enquiry-payments?from=2099-01-01&search=${number}`, { token: admin.token });
    assert.equal(future.body.data.length, 0, 'date filter applies');

    const csv = await fetch(`${h.baseUrl()}/api/admin/enquiry-payments/export?status=ALL&search=${number}`, { headers: { Authorization: `Bearer ${admin.token}` } });
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type'), /text\/csv/);
    const text = await csv.text();
    assert.match(text, /Date \(IST\),Enquiry,Customer/);
    assert.match(text, new RegExp(number));
    assert.match(text, /'=HYPERLINK/, 'formula-looking values are neutralised');

    const dash = await h.api('GET', '/api/admin/dashboard', { token: admin.token });
    assert.ok(dash.body.data.collections.today >= 700);
  });

  test('a walk-in order with cash taken at the shop is confirmed and counted in today’s collection', async () => {
    const product = await h.createProduct({ isActive: false }); // hidden products can still be sold at the counter
    const before = (await h.api('GET', '/api/admin/enquiry-payments', { token: admin.token })).body.summary.today;
    const res = await h.api('POST', '/api/admin/enquiries', {
      token: admin.token,
      body: {
        name: 'Counter Customer',
        phone: '9811122233',
        items: [{ productId: String(product._id), quantity: 2, customization: 'Gupta Family' }],
        quotedAmount: 1200,
        payment: { amount: 500, method: 'CASH' },
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const e = res.body.data;
    assert.equal(e.source, 'WALK_IN');
    assert.equal(e.status, 'CONFIRMED');
    assert.equal(e.quotedAmount, 1200);
    assert.equal(e.amountPaid, 500);
    assert.equal(e.payments[0].method, 'CASH');
    assert.equal(e.payments[0].purpose, 'ADVANCE');

    const after = (await h.api('GET', '/api/admin/enquiry-payments', { token: admin.token })).body.summary.today;
    assert.equal(after - before, 500);

    // A custom item without a catalogue product, paid in full by UPI.
    const custom = await h.api('POST', '/api/admin/enquiries', {
      token: admin.token,
      body: { name: 'Second Walk-in', phone: '9811122244', message: 'Acrylic name plate 12x8', quotedAmount: 800, payment: { amount: 800, method: 'UPI', reference: 'UTR998' } },
    });
    assert.equal(custom.status, 201, JSON.stringify(custom.body));
    assert.equal(custom.body.data.payments[0].purpose, 'FULL');

    const over = await h.api('POST', '/api/admin/enquiries', { token: admin.token, body: { name: 'Over Pay', phone: '9811122255', message: 'Mug', quotedAmount: 100, payment: { amount: 500 } } });
    assert.equal(over.status, 400);

    // Customers cannot create walk-in orders or fake the source.
    const c = await h.createUser();
    assert.equal((await h.api('POST', '/api/admin/enquiries', { token: c.token, body: { name: 'X', phone: '9811122266', message: 'Mug' } })).status, 403);
    const spoof = await h.api('POST', '/api/enquiries', { body: { name: 'Spoof', phone: '9811122277', message: 'I want a printed mug please', source: 'WALK_IN' } });
    const spoofDetail = await h.api('GET', `/api/admin/enquiries/${spoof.body.data.enquiryNumber}`, { token: admin.token });
    assert.notEqual(spoofDetail.body.data.source, 'WALK_IN');
    assert.equal(spoofDetail.body.data.status, 'NEW');
  });

  test('payment endpoints are admin-only', async () => {
    const c = await h.createUser();
    assert.equal((await h.api('GET', '/api/admin/enquiry-payments', { token: c.token })).status, 403);
    const customer = await h.createUser();
    const number = await newEnquiry(customer.token);
    const res = await h.api('POST', `/api/admin/enquiries/${number}/payment-links`, { token: customer.token, body: { amount: 100 } });
    assert.equal(res.status, 403);
  });
});
