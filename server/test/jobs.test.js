const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let admin;
before(async () => {
  await h.start();
  admin = await h.createUser({ role: 'admin' });
});
after(h.stop);

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const hoardingEnquiry = async (token, signage = {}) => {
  const res = await h.api('POST', '/api/enquiries', {
    token,
    body: {
      name: 'Shop Owner',
      phone: '9876512345',
      source: 'SIGNAGE',
      signage: { material: 'Star Flex', width: 10, height: 4, quantity: 2, needsInstallation: true, siteAddress: 'Main Road, Indore', mapLink: 'https://maps.app.goo.gl/abc', ...signage },
    },
  });
  return res;
};

describe('Hoarding enquiries and jobs', () => {
  test('a hoarding enquiry needs no message; size and area are saved and installation is waiting to be scheduled', async () => {
    const customer = await h.createUser();
    const res = await hoardingEnquiry(customer.token);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const detail = await h.api('GET', `/api/admin/enquiries/${res.body.data.enquiryNumber}`, { token: admin.token });
    const e = detail.body.data;
    assert.equal(e.source, 'SIGNAGE');
    assert.equal(e.signage.sqft, 80, '10 × 4 × 2 boards');
    assert.equal(e.work.installStatus, 'TO_SCHEDULE');

    const mine = await h.api('GET', `/api/enquiries/mine/${e.enquiryNumber}`, { token: customer.token });
    assert.equal(mine.body.data.signage.material, 'Star Flex');
    assert.equal(mine.body.data.work.installStatus, 'TO_SCHEDULE');
  });

  test('site address is optional (the team confirms it on the call); the map link must be https', async () => {
    const noAddress = await hoardingEnquiry(null, { siteAddress: '' });
    assert.equal(noAddress.status, 201, JSON.stringify(noAddress.body));
    const badLink = await hoardingEnquiry(null, { mapLink: 'javascript:alert(1)' });
    assert.equal(badLink.status, 400);
  });

  test('printing stage, team, schedule, photos and completion', async () => {
    // Teams are set in store settings.
    const set = await h.api('PATCH', '/api/admin/settings', {
      token: admin.token,
      body: { teams: [{ name: 'Team A', leaderName: 'Ramesh', leaderPhone: '+91 98260 11111' }, { name: 'Team B' }] },
    });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.equal(set.body.data.teams[0].leaderPhone, '9826011111');
    const bad = await h.api('PATCH', '/api/admin/settings', { token: admin.token, body: { teams: [{ name: 'X', leaderPhone: '123' }] } });
    assert.equal(bad.status, 400);

    const customer = await h.createUser();
    const number = (await hoardingEnquiry(customer.token)).body.data.enquiryNumber;
    const n = `/api/admin/enquiries/${number}`;
    await h.api('PATCH', n, { token: admin.token, body: { status: 'CONFIRMED', quotedAmount: 2000 } });

    let r = await h.api('PATCH', `${n}/work`, { token: admin.token, body: { stage: 'PRINTING' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.status, 'IN_PRODUCTION');
    assert.equal(r.body.data.work.stage, 'PRINTING');
    const teamId = String(r.body.data.teams[0]._id);

    // Scheduling without a date is refused; with a date and team it is scheduled.
    r = await h.api('PATCH', `${n}/work`, { token: admin.token, body: { install: { status: 'SCHEDULED' } } });
    assert.equal(r.status, 400);
    r = await h.api('PATCH', `${n}/work`, { token: admin.token, body: { install: { teamId, date: '2030-01-15', time: '10 AM' } } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.work.installStatus, 'SCHEDULED');
    assert.equal(r.body.data.work.teamName, 'Team A');
    assert.equal(r.body.data.work.teamPhone, '9826011111');
    assert.ok(r.body.data.timeline.some((t) => /Installation scheduled on 15 Jan/.test(t.note)));

    // Edit the size: the area is recalculated.
    r = await h.api('PATCH', `${n}/work`, { token: admin.token, body: { signage: { width: 12 } } });
    assert.equal(r.body.data.signage.sqft, 96);

    // The job list shows it.
    const list = await h.api('GET', '/api/admin/jobs', { token: admin.token });
    assert.equal(list.status, 200);
    assert.ok(list.body.data.some((j) => j.enquiryNumber === number));
    assert.equal(list.body.teams.length, 2);

    // Photos of the finished board.
    r = await h.api('POST', `${n}/work/photos`, { token: admin.token, body: { data: PNG, name: 'done.png' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.work.photos.length, 1);
    const bogus = await h.api('POST', `${n}/work/photos`, { token: admin.token, body: { data: 'data:text/html;base64,PGI+' } });
    assert.equal(bogus.status, 400);

    // Installed with balance due → stays open; customer sees the photo.
    r = await h.api('PATCH', `${n}/work`, { token: admin.token, body: { install: { status: 'DONE' } } });
    assert.equal(r.body.data.work.installStatus, 'DONE');
    assert.equal(r.body.data.status, 'IN_PRODUCTION', 'balance is still due');
    const mine = await h.api('GET', `/api/enquiries/mine/${number}`, { token: customer.token });
    assert.equal(mine.body.data.work.photos.length, 1);
    assert.ok(mine.body.data.timeline.some((t) => t.note === 'Installation completed'));

    const photoId = r.body.data.work.photos[0]._id;
    r = await h.api('DELETE', `${n}/work/photos/${photoId}`, { token: admin.token });
    assert.equal(r.body.data.work.photos.length, 0);
  });

  test('installed and fully paid work is completed automatically', async () => {
    const number = (await hoardingEnquiry(null)).body.data.enquiryNumber;
    const n = `/api/admin/enquiries/${number}`;
    await h.api('PATCH', n, { token: admin.token, body: { status: 'CONFIRMED', quotedAmount: 1000 } });
    await h.api('POST', `${n}/payments`, { token: admin.token, body: { amount: 1000, method: 'CASH', purpose: 'FULL' } });
    const r = await h.api('PATCH', `${n}/work`, { token: admin.token, body: { install: { date: '2030-02-01' } } });
    assert.equal(r.body.data.work.installStatus, 'SCHEDULED');
    const done = await h.api('PATCH', `${n}/work`, { token: admin.token, body: { install: { status: 'DONE' } } });
    assert.equal(done.body.data.status, 'COMPLETED');
  });

  test('job endpoints are admin only', async () => {
    const customer = await h.createUser();
    const r = await h.api('GET', '/api/admin/jobs', { token: customer.token });
    assert.equal(r.status, 403);
  });
});
