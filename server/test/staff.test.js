const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let admin;
before(async () => {
  await h.start();
  admin = await h.createUser({ role: 'admin' });
});
after(h.stop);

const A = (method, path, token, body) => h.api(method, `/api/admin${path}`, { token: token || admin.token, body });
const addStaff = async (body) => {
  const res = await A('POST', '/staff', null, body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
};
const login = async (mobile, password = 'Worker@123') => {
  const res = await h.api('POST', '/api/auth/login', { body: { email: mobile, password } });
  return res;
};
const { monthKey, dayKey } = require('../src/services/staffService');
const lastMonth = () => {
  const [y, m] = monthKey().split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

describe('Staff: records, logins and access by role', () => {
  test('owner adds a worker; role preset gives permissions; mobile must be unique', async () => {
    const s = await addStaff({ name: 'Rahul Verma', phone: '9811100001', staffRole: 'COUNTER', salary: 12000 });
    assert.deepEqual(s.permissions.sort(), ['billing', 'enquiries', 'jobs']);
    assert.equal(s.payType, 'MONTHLY');
    const dup = await A('POST', '/staff', null, { name: 'Other', phone: '9811100001' });
    assert.equal(dup.status, 400);
    const noName = await A('POST', '/staff', null, { name: ' ' });
    assert.equal(noName.status, 400);
    const list = await A('GET', '/staff');
    assert.ok(list.body.data.some((x) => x.name === 'Rahul Verma' && x.balance === 0 && x.canLogin === false));
  });

  test('a counter login signs in with mobile and sees billing + enquiries, not money totals, settings or staff', async () => {
    const s = await addStaff({ name: 'Counter Ka', phone: '9811100002', staffRole: 'COUNTER' });
    const short = await A('PUT', `/staff/${s._id}/login`, null, { password: 'abc' });
    assert.equal(short.status, 400);
    const set = await A('PUT', `/staff/${s._id}/login`, null, { password: 'Worker@123' });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.equal(set.body.data.login.isActive, true);

    const res = await login('9811100002');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.user.role, 'staff');
    const token = res.body.data.accessToken;

    assert.equal((await A('GET', '/billing/bills', token)).status, 200);
    assert.equal((await A('GET', '/enquiries', token)).status, 200);
    assert.equal((await A('GET', '/jobs', token)).status, 200);
    assert.equal((await A('GET', '/settings', token)).status, 200);
    for (const [m, p] of [
      ['GET', '/billing/summary'],
      ['GET', '/billing/payments'],
      ['GET', '/billing/bills/export'],
      ['GET', '/dashboard'],
      ['GET', '/orders'],
      ['GET', '/staff'],
      ['GET', '/staff/salary'],
      ['PATCH', '/settings'],
      ['GET', '/reports/sales'],
      ['GET', '/products'],
    ]) {
      assert.equal((await A(m, p, token, m === 'GET' ? undefined : {})).status, 403, `${m} ${p} should be owner-only`);
    }
    const me = await A('GET', '/staff/me', token);
    assert.equal(me.status, 200);
    assert.equal(me.body.data.staff.name, 'Counter Ka');

    // A customer account still cannot open the admin panel.
    const customer = await h.createUser();
    assert.equal((await A('GET', '/billing/bills', customer.token)).status, 403);

    // Turning the login off signs them out.
    await A('DELETE', `/staff/${s._id}/login`);
    assert.equal((await A('GET', '/billing/bills', token)).status, 401);
    assert.equal((await login('9811100002')).status, 401);
  });

  test('permissions changed by the owner apply to the login; leaving disables it', async () => {
    const s = await addStaff({ name: 'Desi Gner', phone: '9811100003', staffRole: 'DESIGNER' });
    await A('PUT', `/staff/${s._id}/login`, null, { password: 'Worker@123' });
    const token = (await login('9811100003')).body.data.accessToken;
    assert.equal((await A('GET', '/billing/bills', token)).status, 403);
    await A('PATCH', `/staff/${s._id}`, null, { permissions: ['enquiries', 'jobs', 'billing', 'not-a-permission'] });
    assert.equal((await A('GET', '/billing/bills', token)).status, 200);
    const got = await A('GET', `/staff/${s._id}`);
    assert.deepEqual(got.body.data.permissions.sort(), ['billing', 'enquiries', 'jobs']);

    const left = await A('PATCH', `/staff/${s._id}`, null, { isActive: false });
    assert.equal(left.status, 200);
    assert.ok(left.body.data.leftDate);
    assert.equal((await A('GET', '/billing/bills', token)).status, 401);
  });
});

describe('Staff: attendance and salary', () => {
  test('mark attendance for a day, read the month, no future days', async () => {
    const s = await addStaff({ name: 'Hazri Wala', phone: '9811100010', staffRole: 'PRINTER', salary: 15000, joinDate: '2020-01-01' });
    const today = dayKey();
    const save = await A('PUT', '/staff/attendance', null, { date: today, entries: [{ staff: s._id, status: 'PRESENT' }] });
    assert.equal(save.status, 200, JSON.stringify(save.body));
    assert.equal(save.body.data.rows.find((r) => String(r.staff._id) === String(s._id)).status, 'PRESENT');
    // Change and clear.
    await A('PUT', '/staff/attendance', null, { date: today, entries: [{ staff: s._id, status: 'HALF', note: 'left at 2' }] });
    let day = await A('GET', `/staff/attendance?date=${today}`);
    assert.equal(day.body.data.rows.find((r) => String(r.staff._id) === String(s._id)).status, 'HALF');
    await A('PUT', '/staff/attendance', null, { date: today, entries: [{ staff: s._id, status: '' }] });
    day = await A('GET', `/staff/attendance?date=${today}`);
    assert.equal(day.body.data.rows.find((r) => String(r.staff._id) === String(s._id)).status, '');

    const future = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    assert.equal((await A('PUT', '/staff/attendance', null, { date: future, entries: [{ staff: s._id, status: 'PRESENT' }] })).status, 400);
    assert.equal((await A('PUT', '/staff/attendance', null, { date: today, entries: [{ staff: s._id, status: 'WHAT' }] })).status, 400);

    const month = await A('GET', `/staff/attendance/month?month=${monthKey()}`);
    assert.equal(month.status, 200);
    assert.ok(month.body.data.rows.some((r) => String(r.staff._id) === String(s._id)));
  });

  test('monthly salary is cut for absent / leave / half days; finalize once; advances and payments make the balance', async () => {
    const month = lastMonth();
    const [y, m] = month.split('-').map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const s = await addStaff({ name: 'Salary Wala', phone: '9811100011', staffRole: 'DESIGNER', salary: 30000, joinDate: '2020-01-01' });
    const d = (n) => `${month}-${String(n).padStart(2, '0')}`;
    for (const [n, status] of [[1, 'ABSENT'], [2, 'ABSENT'], [3, 'HALF'], [4, 'LEAVE'], [5, 'PRESENT'], [6, 'HOLIDAY']]) {
      const r = await A('PUT', '/staff/attendance', null, { date: d(n), entries: [{ staff: s._id, status }] });
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
    const sheet = await A('GET', `/staff/salary?month=${month}`);
    const row = sheet.body.data.rows.find((r) => String(r.staff._id) === String(s._id));
    const expected = Math.round(30000 - (30000 / days) * 3.5);
    assert.equal(row.calc.gross, expected);
    assert.equal(row.calc.absent, 2);
    assert.equal(row.calc.half, 1);
    assert.equal(row.salaryTxn, null);

    const fin = await A('POST', `/staff/${s._id}/salary`, null, { month });
    assert.equal(fin.status, 201, JSON.stringify(fin.body));
    assert.equal(fin.body.data.amount, expected);
    assert.equal((await A('POST', `/staff/${s._id}/salary`, null, { month })).status, 409);

    const adv = await A('POST', `/staff/${s._id}/txns`, null, { type: 'ADVANCE', amount: 5000, method: 'UPI', date: d(10), note: 'ghar ka kaam' });
    assert.equal(adv.status, 201, JSON.stringify(adv.body));
    await A('POST', `/staff/${s._id}/txns`, null, { type: 'PAYMENT', amount: 20000, method: 'CASH', date: d(days) });
    await A('POST', `/staff/${s._id}/txns`, null, { type: 'BONUS', amount: 1000, date: d(days) });
    assert.equal((await A('POST', `/staff/${s._id}/txns`, null, { type: 'SALARY', amount: 10 })).status, 400);
    assert.equal((await A('POST', `/staff/${s._id}/txns`, null, { type: 'ADVANCE', amount: 0 })).status, 400);

    let got = await A('GET', `/staff/${s._id}`);
    assert.equal(got.body.data.balance, expected - 5000 - 20000 + 1000);

    // A wrong entry is removed (kept as void) and the balance follows.
    const del = await A('POST', `/staff/txns/${adv.body.data._id}/void`, null, { reason: 'galat entry' });
    assert.equal(del.status, 200);
    got = await A('GET', `/staff/${s._id}`);
    assert.equal(got.body.data.balance, expected - 20000 + 1000);
    assert.ok(got.body.data.txns.some((t) => t.status === 'VOID' && t.voidReason === 'galat entry'));

    const slip = await A('GET', `/staff/${s._id}/slip?month=${month}`);
    assert.equal(slip.status, 200);
    assert.equal(slip.body.data.opening, 0);
    assert.equal(slip.body.data.closing, expected - 20000 + 1000);
    assert.equal(slip.body.data.calc.gross, expected);
  });

  test('daily-wage worker is paid for present, holiday and half days only', async () => {
    const month = lastMonth();
    const s = await addStaff({ name: 'Dihadi Wala', phone: '9811100012', staffRole: 'HELPER', payType: 'DAILY', salary: 600, joinDate: '2020-01-01' });
    for (const [n, status] of [[1, 'PRESENT'], [2, 'PRESENT'], [3, 'HALF'], [4, 'ABSENT'], [5, 'HOLIDAY']]) {
      await A('PUT', '/staff/attendance', null, { date: `${month}-0${n}`, entries: [{ staff: s._id, status }] });
    }
    const sheet = await A('GET', `/staff/salary?month=${month}`);
    const row = sheet.body.data.rows.find((r) => String(r.staff._id) === String(s._id));
    assert.equal(row.calc.gross, 600 * 3.5);
  });

  test('a manager with "attendance" can mark hazri but not see salary', async () => {
    const mgr = await addStaff({ name: 'Mana Ger', phone: '9811100013', staffRole: 'OTHER', permissions: ['attendance'] });
    await A('PUT', `/staff/${mgr._id}/login`, null, { password: 'Worker@123' });
    const token = (await login('9811100013')).body.data.accessToken;
    const day = await A('GET', '/staff/attendance', token);
    assert.equal(day.status, 200);
    const save = await A('PUT', '/staff/attendance', token, { date: dayKey(), entries: [{ staff: mgr._id, status: 'PRESENT' }] });
    assert.equal(save.status, 200);
    assert.equal(save.body.data.rows.find((r) => String(r.staff._id) === String(mgr._id)).markedBy, 'Mana Ger');
    assert.equal((await A('GET', '/staff/salary', token)).status, 403);
    assert.equal((await A('GET', `/staff/${mgr._id}`, token)).status, 403);
  });
});

describe('Staff: jobs given to workers', () => {
  test('owner gives a job to a fitter; the fitter sees only own jobs, without money, and can update progress only', async () => {
    const fitter = await addStaff({ name: 'Fitter Raju', phone: '9811100020', staffRole: 'FITTER' });
    await A('PUT', `/staff/${fitter._id}/login`, null, { password: 'Worker@123' });
    const ftoken = (await login('9811100020')).body.data.accessToken;

    const mk = async (phone) => {
      const res = await h.api('POST', '/api/enquiries', { body: { name: 'Board Customer', phone, source: 'SIGNAGE', signage: { material: 'Flex', width: 10, height: 5, quantity: 1, needsInstallation: true } } });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const n = res.body.data.enquiryNumber;
      await A('PATCH', `/enquiries/${n}`, null, { status: 'CONFIRMED', quotedAmount: 5000 });
      return n;
    };
    const mine = await mk('9876500001');
    const other = await mk('9876500002');

    const assign = await A('PATCH', `/enquiries/${mine}/work`, null, { staffIds: [String(fitter._id)] });
    assert.equal(assign.status, 200, JSON.stringify(assign.body));
    assert.equal(assign.body.data.work.assignedStaff[0].name, 'Fitter Raju');
    assert.ok(assign.body.data.timeline.some((t) => t.note === 'Work given to Fitter Raju' && t.visibleToCustomer === false));
    assert.ok(Array.isArray(assign.body.data.staff));

    const jobs = await A('GET', '/jobs', ftoken);
    assert.equal(jobs.status, 200);
    const numbers = jobs.body.data.map((j) => j.enquiryNumber);
    assert.ok(numbers.includes(mine));
    assert.ok(!numbers.includes(other));
    assert.equal(jobs.body.data[0].quotedAmount, undefined, 'no money for fitters');

    const card = await A('GET', `/enquiries/${mine}`, ftoken);
    assert.equal(card.status, 200);
    assert.equal(card.body.data.jobView, true);
    assert.equal(card.body.data.payments, undefined);
    assert.equal(card.body.data.quotedAmount, undefined);
    assert.equal((await A('GET', `/enquiries/${other}`, ftoken)).status, 403);
    assert.equal((await A('GET', '/enquiries', ftoken)).status, 403);

    // Progress: allowed. Reassigning / changing size: ignored for own-jobs logins.
    const upd = await A('PATCH', `/enquiries/${mine}/work`, ftoken, { stage: 'PRINTED', staffIds: [], signage: { width: 99 }, install: { note: 'site pe pahuch gaye' } });
    assert.equal(upd.status, 200, JSON.stringify(upd.body));
    assert.equal(upd.body.data.work.stage, 'PRINTED');
    assert.equal(upd.body.data.work.installNote, 'site pe pahuch gaye');
    assert.equal(upd.body.data.work.assignedStaff.length, 1);
    assert.equal(upd.body.data.signage.width, 10);
    assert.equal((await A('PATCH', `/enquiries/${other}/work`, ftoken, { stage: 'PRINTED' })).status, 403);

    // Work history for the worker, with sq.ft of finished jobs.
    await A('PATCH', `/enquiries/${mine}/work`, null, { install: { date: dayKey(), status: 'DONE' } });
    const hist = await A('GET', `/staff/${fitter._id}/jobs`);
    assert.equal(hist.status, 200);
    assert.equal(hist.body.data.totals.jobs, 1);
    assert.equal(hist.body.data.totals.sqft, 50);
  });

  test('a team leader with a login sees the jobs given to their team', async () => {
    const leader = await addStaff({ name: 'Team Leader', phone: '9811100021', staffRole: 'FITTER' });
    await A('PUT', `/staff/${leader._id}/login`, null, { password: 'Worker@123' });
    const set = await A('PATCH', '/settings', null, { teams: [{ name: 'Team L', leaderName: 'Team Leader', leaderPhone: '9811100021' }] });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    const teamId = set.body.data.teams[0]._id;
    const res = await h.api('POST', '/api/enquiries', { body: { name: 'Team Job', phone: '9876500003', source: 'SIGNAGE', signage: { width: 4, height: 3, needsInstallation: true } } });
    const n = res.body.data.enquiryNumber;
    await A('PATCH', `/enquiries/${n}/work`, null, { install: { teamId } });
    const token = (await login('9811100021')).body.data.accessToken;
    const jobs = await A('GET', '/jobs', token);
    assert.ok(jobs.body.data.some((j) => j.enquiryNumber === n));
  });
});
