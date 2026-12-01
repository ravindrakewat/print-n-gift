const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

// 1×1 transparent PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

let admin;
before(async () => {
  await h.start();
  admin = await h.createUser({ role: 'admin' });
});
after(h.stop);

const baseBody = (product, extra = {}) => ({
  name: 'Asha Verma',
  phone: '+91 98765 43210',
  preferredContact: 'WHATSAPP',
  items: [{ productId: String(product._id), quantity: 25, customization: 'Company logo on both sides' }],
  ...extra,
});

describe('Customer enquiries', () => {
  test('a guest can send an enquiry with products and reference images', async () => {
    const product = await h.createProduct();
    const res = await h.api('POST', '/api/enquiries', {
      body: baseBody(product, { attachments: [{ name: 'logo.png', data: PNG }], message: 'Need these for Diwali' }),
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.match(res.body.data.enquiryNumber, /^ENQ-\d{6}-\d{4}$/);
    assert.equal(res.body.data.phone, '9876543210', 'phone is normalised to 10 digits');
    assert.equal(res.body.data.linkedToAccount, false);
    assert.deepEqual(res.body.data.items, [{ name: product.name, quantity: 25 }]);
  });

  test('a general enquiry without products needs a description', async () => {
    const res = await h.api('POST', '/api/enquiries', { body: { name: 'Ravi', phone: '9876543210', message: 'hi' } });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.some((e) => /what you would like/.test(e)));

    const ok = await h.api('POST', '/api/enquiries', {
      body: { name: 'Ravi', phone: '9876543210', message: 'Need 200 printed t-shirts for a college fest', source: 'GENERAL' },
    });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
  });

  test('invalid input is rejected with every problem listed', async () => {
    const res = await h.api('POST', '/api/enquiries', {
      body: {
        name: 'A',
        phone: '12345',
        email: 'not-an-email',
        pincode: '12',
        requiredBy: '2001-01-01',
        items: [{ productId: 'nope', quantity: 1 }],
        attachments: [{ data: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }],
      },
    });
    assert.equal(res.status, 400);
    const text = res.body.errors.join(' | ');
    for (const re of [/name/, /mobile/, /email/, /Pincode/, /past/, /Product 1/, /JPG, PNG or WebP/]) assert.match(text, re);
  });

  test('an inactive product cannot be enquired about', async () => {
    const product = await h.createProduct({ isActive: false });
    const res = await h.api('POST', '/api/enquiries', { body: baseBody(product) });
    assert.equal(res.status, 400);
  });

  test('a signed-in customer sees their enquiry, the cart is emptied, and internal notes stay private', async () => {
    const ctx = await h.customerWithCart();
    const res = await h.api('POST', '/api/enquiries', { token: ctx.token, body: baseBody(ctx.product, { source: 'CART' }) });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.linkedToAccount, true);
    const number = res.body.data.enquiryNumber;

    const cart = await h.api('GET', '/api/cart', { token: ctx.token });
    assert.equal(cart.body.data.items.length, 0, 'cart was handed over to the enquiry');

    // Admin: internal note, then a shared quote with a status change.
    const internal = await h.api('PATCH', `/api/admin/enquiries/${number}`, {
      token: admin.token,
      body: { note: 'Customer sounded unsure about budget', shareWithCustomer: false, internalNotes: 'VIP lead' },
    });
    assert.equal(internal.status, 200, JSON.stringify(internal.body));

    const quoted = await h.api('PATCH', `/api/admin/enquiries/${number}`, {
      token: admin.token,
      body: { status: 'QUOTED', quotedAmount: 4500, note: 'Mock-up sent on WhatsApp' },
    });
    assert.equal(quoted.status, 200, JSON.stringify(quoted.body));
    assert.equal(quoted.body.data.status, 'QUOTED');
    assert.equal(quoted.body.data.quotedAmount, 4500);

    const mine = await h.api('GET', `/api/enquiries/mine/${number}`, { token: ctx.token });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.data.quotedAmount, 4500);
    assert.equal(mine.body.data.internalNotes, undefined);
    const notes = mine.body.data.timeline.map((t) => t.note).join(' ');
    assert.doesNotMatch(notes, /unsure about budget/);
    assert.match(notes, /Mock-up sent/);

    const list = await h.api('GET', '/api/enquiries/mine', { token: ctx.token });
    assert.equal(list.body.data.length, 1);

    const notifications = await h.api('GET', '/api/notifications', { token: ctx.token });
    const titles = JSON.stringify(notifications.body);
    assert.match(titles, /Quote shared/);
  });

  test('customers cannot read other customers’ enquiries; admin endpoints need the admin role', async () => {
    const a = await h.createUser();
    const b = await h.createUser();
    const product = await h.createProduct();
    const res = await h.api('POST', '/api/enquiries', { token: a.token, body: baseBody(product) });
    const number = res.body.data.enquiryNumber;

    assert.equal((await h.api('GET', `/api/enquiries/mine/${number}`, { token: b.token })).status, 404);
    assert.equal((await h.api('GET', '/api/enquiries/mine')).status, 401);
    assert.equal((await h.api('GET', '/api/admin/enquiries', { token: a.token })).status, 403);
    assert.equal((await h.api('PATCH', `/api/admin/enquiries/${number}`, { token: a.token, body: { status: 'CANCELLED' } })).status, 403);
  });

  test('admin can list, filter and search enquiries, and sees attachments on the detail page', async () => {
    const product = await h.createProduct({ name: 'Magic Mug Special' });
    const created = await h.api('POST', '/api/enquiries', {
      body: baseBody(product, { name: 'Meera Search', attachments: [{ name: 'photo.png', data: PNG }] }),
    });
    const number = created.body.data.enquiryNumber;

    const list = await h.api('GET', '/api/admin/enquiries?status=NEW&search=Meera', { token: admin.token });
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.data[0].attachments, undefined, 'image data is not sent in lists');
    assert.ok(list.body.statusCounts.NEW >= 1);

    const open = await h.api('GET', '/api/admin/enquiries?status=OPEN&search=Magic%20Mug', { token: admin.token });
    assert.equal(open.body.data.length, 1);

    const detail = await h.api('GET', `/api/admin/enquiries/${number}`, { token: admin.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.attachments.length, 1);
    assert.match(detail.body.data.attachments[0].data, /^data:image\/png;base64,/);

    const bad = await h.api('PATCH', `/api/admin/enquiries/${number}`, { token: admin.token, body: { status: 'SHIPPED_TO_MARS' } });
    assert.equal(bad.status, 400);

    const done = await h.api('PATCH', `/api/admin/enquiries/${number}`, { token: admin.token, body: { status: 'COMPLETED' } });
    assert.equal(done.body.data.status, 'COMPLETED');
    assert.ok(done.body.data.closedAt);

    const dash = await h.api('GET', '/api/admin/dashboard', { token: admin.token });
    assert.equal(dash.status, 200);
    assert.equal(typeof dash.body.data.newEnquiries, 'number');
    assert.ok(Array.isArray(dash.body.data.recentEnquiries));
  });

  test('a quick enquiry needs only name and mobile, and records the ad it came from', async () => {
    const res = await h.api('POST', '/api/enquiries', {
      body: {
        name: 'Ad Visitor',
        phone: '9123456789',
        source: 'QUICK',
        attribution: { utmSource: 'facebook', utmCampaign: 'diwali-nameplates', fbclid: 'IwAR123', landingPage: '/product/x', evil: { $gt: '' } },
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const detail = await h.api('GET', `/api/admin/enquiries/${res.body.data.enquiryNumber}`, { token: admin.token });
    assert.equal(detail.body.data.source, 'QUICK');
    assert.match(detail.body.data.message, /contact me/);
    assert.equal(detail.body.data.attribution.utmSource, 'facebook');
    assert.equal(detail.body.data.attribution.utmCampaign, 'diwali-nameplates');
    assert.equal(detail.body.data.attribution.evil, undefined);

    const bad = await h.api('POST', '/api/enquiries', { body: { name: 'X', phone: '123', source: 'QUICK' } });
    assert.equal(bad.status, 400, 'quick enquiries still need a valid name and mobile');
  });

  test('Meta Pixel ID is validated and exposed for the storefront', async () => {
    const bad = await h.api('PATCH', '/api/admin/settings', { token: admin.token, body: { metaPixelId: '<script>' } });
    assert.equal(bad.status, 400);
    const ok = await h.api('PATCH', '/api/admin/settings', { token: admin.token, body: { metaPixelId: '123456789012345' } });
    assert.equal(ok.status, 200);
    const pub = await h.api('GET', '/api/settings/public');
    assert.equal(pub.body.data.metaPixelId, '123456789012345');
  });

  test('store settings expose the WhatsApp number publicly, normalised to digits', async () => {
    const res = await h.api('PATCH', '/api/admin/settings', { token: admin.token, body: { whatsappNumber: '98765 43210', enquiryResponseHours: 12 } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const pub = await h.api('GET', '/api/settings/public');
    assert.equal(pub.body.data.whatsappNumber, '919876543210');
    assert.equal(pub.body.data.enquiryResponseHours, 12);
  });
});
