const mongoose = require('mongoose');
const { Staff, Attendance, StaffTxn, User, Session } = require('../models');
const ApiError = require('../utils/ApiError');
const { ROLE_PRESETS, STAFF_ROLES, cleanPermissions } = require('../utils/permissions');

/**
 * Staff (workers): their records, admin-panel logins, daily attendance, salary worked out
 * from attendance, advances / payments (a running account per worker) and printable slips.
 * Days and months are India time: a day is 'YYYY-MM-DD', a month 'YYYY-MM'.
 */

const ATT_STATUSES = Attendance.STATUSES;
const TXN_TYPES = StaffTxn.TXN_TYPES;
const MANUAL_TXN_TYPES = ['BONUS', 'DEDUCTION', 'ADVANCE', 'PAYMENT'];
const METHODS = ['CASH', 'UPI', 'BANK', 'OTHER'];
const PHONE_RE = /^[6-9]\d{9}$/;
const SIGN = { SALARY: 1, BONUS: 1, DEDUCTION: -1, ADVANCE: -1, PAYMENT: -1 };

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const byNameOf = (u) => (u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.name || 'Admin' : '');
const isId = (v) => mongoose.isValidObjectId(v);

/* ─── Dates (IST) ──────────────────────────────────────── */
const dayKey = (d = new Date()) => new Date(new Date(d).getTime() + 330 * 60000).toISOString().slice(0, 10);
const monthKey = (d = new Date()) => dayKey(d).slice(0, 7);
/** 'YYYY-MM-DD' → Date at noon IST (never shifts a day between time zones). */
const dayDate = (key) => new Date(`${key}T12:00:00+05:30`);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const daysIn = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const monthDays = (month) => Array.from({ length: daysIn(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);

const parseDayKey = (v, label) => {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).slice(0, 10);
  if (!DAY_RE.test(s) || Number.isNaN(dayDate(s).getTime())) throw new ApiError(400, `${label} is not a valid date.`);
  return s;
};
const parseMonth = (v) => {
  const m = v ? String(v) : monthKey();
  if (!MONTH_RE.test(m)) throw new ApiError(400, 'Month must look like 2026-04.');
  return m;
};

/** Is the worker on the rolls on this day (joined and not yet left)? */
const employedOn = (s, key) => (!s.joinDate || dayKey(s.joinDate) <= key) && (!s.leftDate || dayKey(s.leftDate) >= key);

const findStaff = async (id) => {
  if (!isId(id)) throw new ApiError(404, 'Staff not found');
  const s = await Staff.findById(id);
  if (!s) throw new ApiError(404, 'Staff not found');
  return s;
};

/* ─── Balances ─────────────────────────────────────────── */
/** Map staffId → balance (positive: shop still has to pay; negative: advance to recover). */
const balances = async (ids) => {
  const match = { status: 'ACTIVE' };
  if (ids) match.staff = { $in: ids.map((x) => new mongoose.Types.ObjectId(String(x))) };
  const rows = await StaffTxn.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$staff',
        balance: {
          $sum: { $cond: [{ $in: ['$type', ['SALARY', 'BONUS']] }, '$amount', { $multiply: ['$amount', -1] }] },
        },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), r2(r.balance)]));
};

/* ─── Salary from attendance ───────────────────────────── */
/**
 * Pay for a month from the attendance marked.
 *  Monthly: full salary, minus one day's pay (salary ÷ days in month) for each absent / leave
 *           day, half for a half day, and for days before joining or after leaving.
 *           Unmarked days are paid (nobody loses pay because attendance was not filled).
 *  Daily:   wage × (present + holidays + ½ × half days). Unmarked days are not paid.
 */
const computeSalary = (s, month, records) => {
  const days = monthDays(month);
  const byDay = new Map(records.map((r) => [r.day, r.status]));
  const c = { PRESENT: 0, ABSENT: 0, HALF: 0, LEAVE: 0, HOLIDAY: 0, unmarked: 0, notEmployed: 0 };
  const today = dayKey();
  let future = 0;
  for (const d of days) {
    if (!employedOn(s, d)) c.notEmployed += 1;
    else if (byDay.has(d)) c[byDay.get(d)] += 1;
    else if (d > today) future += 1;
    else c.unmarked += 1;
  }
  const rate = Number(s.salary) || 0;
  let perDay;
  let unpaidDays;
  let paidDays;
  let gross;
  if (s.payType === 'DAILY') {
    perDay = rate;
    paidDays = c.PRESENT + c.HOLIDAY + c.HALF * 0.5;
    unpaidDays = null;
    gross = r2(rate * paidDays);
  } else {
    perDay = r2(rate / days.length);
    unpaidDays = c.ABSENT + c.LEAVE + c.HALF * 0.5 + c.notEmployed;
    paidDays = days.length - unpaidDays;
    gross = Math.max(0, Math.round(rate - (rate / days.length) * unpaidDays));
  }
  return {
    month,
    payType: s.payType,
    rate,
    daysInMonth: days.length,
    present: c.PRESENT,
    absent: c.ABSENT,
    half: c.HALF,
    leave: c.LEAVE,
    holiday: c.HOLIDAY,
    unmarked: c.unmarked,
    notEmployed: c.notEmployed,
    futureDays: future,
    perDay,
    paidDays,
    unpaidDays,
    gross: Math.round(gross),
  };
};

/* ─── Staff records ────────────────────────────────────── */
const loginInfo = async (s) => {
  if (!s.user) return null;
  const u = await User.findById(s.user).select('phone isActive role').lean();
  return u && u.role === 'staff' ? { phone: u.phone, isActive: u.isActive !== false } : null;
};

const shape = (s, extra = {}) => {
  const o = typeof s.toObject === 'function' ? s.toObject() : s;
  return { ...o, ...extra };
};

/** All staff with today's attendance, account balance and whether they can log in. */
const listStaff = async (query = {}) => {
  const filter = {};
  if (query.status === 'left') filter.isActive = false;
  else if (query.status !== 'all') filter.isActive = true;
  const search = str(query.search, 60);
  if (search) {
    const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: re }, { phone: re }, { designation: re }];
  }
  const rows = await Staff.find(filter).sort({ isActive: -1, name: 1 }).lean();
  const ids = rows.map((r) => r._id);
  const today = dayKey();
  const [bal, att, users] = await Promise.all([
    balances(ids),
    Attendance.find({ staff: { $in: ids }, day: today }).select('staff status').lean(),
    User.find({ _id: { $in: rows.map((r) => r.user).filter(Boolean) }, role: 'staff' }).select('isActive').lean(),
  ]);
  const attBy = new Map(att.map((a) => [String(a.staff), a.status]));
  const userOn = new Map(users.map((u) => [String(u._id), u.isActive !== false]));
  return rows.map((r) => ({
    ...r,
    balance: bal.get(String(r._id)) || 0,
    today: attBy.get(String(r._id)) || '',
    canLogin: Boolean(r.user && userOn.get(String(r.user))),
  }));
};

const applyFields = async (s, body, errors) => {
  if (body.name !== undefined) {
    const name = str(body.name, 100);
    if (!name) errors.push('Name is required.');
    else s.name = name;
  }
  if (body.phone !== undefined) {
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    if (phone && !PHONE_RE.test(phone)) errors.push('Mobile number must be 10 digits starting with 6-9.');
    else {
      if (phone) {
        const dup = await Staff.findOne({ phone, _id: { $ne: s._id }, isActive: true }).select('name').lean();
        if (dup) errors.push(`This mobile number is already used for ${dup.name}.`);
      }
      if (!phone && s.user) errors.push('A worker with a login needs a mobile number. Remove the login first.');
      s.phone = phone;
    }
  }
  if (body.staffRole !== undefined) {
    if (!STAFF_ROLES.includes(body.staffRole)) errors.push('Unknown work type.');
    else s.staffRole = body.staffRole;
  }
  if (body.designation !== undefined) s.designation = str(body.designation, 60);
  if (body.payType !== undefined) {
    if (!['MONTHLY', 'DAILY'].includes(body.payType)) errors.push('Pay must be monthly or daily.');
    else s.payType = body.payType;
  }
  if (body.salary !== undefined) {
    const n = Number(body.salary || 0);
    if (!Number.isFinite(n) || n < 0 || n > 10000000) errors.push('Salary must be a positive amount.');
    else s.salary = r2(n);
  }
  for (const [k, label] of [['joinDate', 'Joining date'], ['leftDate', 'Leaving date']]) {
    if (body[k] !== undefined) {
      try {
        const key = parseDayKey(body[k], label);
        s[k] = key ? dayDate(key) : null;
      } catch (e) {
        errors.push(e.message);
      }
    }
  }
  if (s.joinDate && s.leftDate && dayKey(s.leftDate) < dayKey(s.joinDate)) errors.push('Leaving date is before the joining date.');
  if (body.address !== undefined) s.address = str(body.address, 300);
  if (body.emergencyContact !== undefined) s.emergencyContact = str(body.emergencyContact, 100);
  if (body.notes !== undefined) s.notes = str(body.notes, 1000);
  if (body.permissions !== undefined) s.permissions = cleanPermissions(body.permissions);
};

const createStaff = async (body = {}) => {
  const s = new Staff({ name: 'x', staffRole: 'OTHER' });
  const errors = [];
  if (!str(body.name, 100)) errors.push('Name is required.');
  await applyFields(s, { staffRole: 'OTHER', ...body }, errors);
  if (body.permissions === undefined) s.permissions = [...(ROLE_PRESETS[s.staffRole] || [])];
  if (!s.joinDate) s.joinDate = dayDate(dayKey());
  if (errors.length) throw new ApiError(400, 'Could not save', errors);
  await s.save();
  return s;
};

/** Keep the login (User) in step with the staff record: name, mobile, permissions, on/off. */
const syncLogin = async (s) => {
  if (!s.user) return;
  const u = await User.findById(s.user);
  if (!u || u.role !== 'staff') return;
  const [first, ...rest] = s.name.split(/\s+/);
  u.firstName = first || s.name;
  u.lastName = rest.join(' ') || '.';
  if (s.phone) u.phone = s.phone;
  u.permissions = s.permissions;
  const wasActive = u.isActive !== false;
  if (!s.isActive) u.isActive = false;
  await u.save();
  if (wasActive && u.isActive === false) await Session.deleteMany({ user: u._id });
};

const updateStaff = async (id, body = {}) => {
  const s = await findStaff(id);
  const errors = [];
  await applyFields(s, body, errors);
  if (body.isActive !== undefined) {
    const active = body.isActive !== false;
    if (!active && s.isActive) {
      s.isActive = false;
      if (!s.leftDate) s.leftDate = dayDate(dayKey());
    } else if (active && !s.isActive) {
      s.isActive = true;
      if (body.leftDate === undefined) s.leftDate = null;
    }
  }
  if (errors.length) throw new ApiError(400, 'Could not save', errors);
  await s.save();
  await syncLogin(s);
  return s;
};

/** Create or update a worker's login. They sign in with their mobile number and this password. */
const setLogin = async (id, body = {}) => {
  const s = await findStaff(id);
  if (!s.isActive) throw new ApiError(400, 'This worker has left. Make them active again first.');
  if (!PHONE_RE.test(s.phone || '')) throw new ApiError(400, 'Add the worker’s 10-digit mobile number first — they sign in with it.');
  const password = typeof body.password === 'string' ? body.password : '';
  if (password && (password.length < 8 || password.length > 128)) throw new ApiError(400, 'Password must be at least 8 characters.');
  if (body.permissions !== undefined) s.permissions = cleanPermissions(body.permissions);

  let u = s.user ? await User.findById(s.user).select('+password') : null;
  if (u && u.role !== 'staff') u = null;
  const clash = await User.findOne({ phone: s.phone, role: 'staff', ...(u ? { _id: { $ne: u._id } } : {}) }).select('_id staffProfile isActive');
  if (clash && clash.isActive !== false && String(clash.staffProfile) !== String(s._id)) {
    throw new ApiError(409, 'Another staff login already uses this mobile number.');
  }
  if (!u && clash) u = await User.findById(clash._id).select('+password'); // an old login for this number: reuse it

  const [first, ...rest] = s.name.split(/\s+/);
  if (!u) {
    if (!password) throw new ApiError(400, 'Set a password for the login.');
    u = new User({
      firstName: first || s.name,
      lastName: rest.join(' ') || '.',
      email: `staff.${s.phone}.${String(s._id).slice(-6)}@staff.local`,
      phone: s.phone,
      password,
      role: 'staff',
      isVerified: true,
    });
  } else if (password) u.password = password;
  u.firstName = first || s.name;
  u.lastName = rest.join(' ') || '.';
  u.phone = s.phone;
  u.permissions = s.permissions;
  u.staffProfile = s._id;
  u.isActive = true;
  await u.save();
  if (password && s.user) await Session.deleteMany({ user: u._id }); // new password: sign out old devices
  s.user = u._id;
  await s.save();
  return s;
};

/** Turn off a worker's login and sign them out everywhere. Their records stay. */
const removeLogin = async (id) => {
  const s = await findStaff(id);
  if (s.user) {
    await User.updateOne({ _id: s.user, role: 'staff' }, { $set: { isActive: false } });
    await Session.deleteMany({ user: s.user });
  }
  return s;
};

const getStaff = async (id) => {
  const s = await findStaff(id);
  const [login, bal, txns] = await Promise.all([
    loginInfo(s),
    balances([s._id]),
    StaffTxn.find({ staff: s._id }).sort({ date: -1, createdAt: -1 }).limit(300).lean(),
  ]);
  return shape(s, { login, balance: bal.get(String(s._id)) || 0, txns });
};

/* ─── Attendance ───────────────────────────────────────── */
/** Everyone on the rolls that day with what was marked. */
const dayAttendance = async (query = {}) => {
  const day = parseDayKey(query.date, 'Date') || dayKey();
  const staff = (await Staff.find({ $or: [{ isActive: true }, { leftDate: { $gte: dayDate(day) } }] }).sort({ name: 1 }).lean()).filter((s) => employedOn(s, day));
  const records = await Attendance.find({ day, staff: { $in: staff.map((s) => s._id) } }).lean();
  const by = new Map(records.map((r) => [String(r.staff), r]));
  return {
    date: day,
    rows: staff.map((s) => {
      const r = by.get(String(s._id));
      return { staff: { _id: s._id, name: s.name, staffRole: s.staffRole, designation: s.designation, phone: s.phone }, status: r?.status || '', note: r?.note || '', markedBy: r?.markedBy || '' };
    }),
  };
};

/** Mark (or clear) attendance for one day. Body: { date, entries: [{ staff, status, note }] } */
const markAttendance = async (body = {}, user) => {
  const day = parseDayKey(body.date, 'Date') || dayKey();
  if (day > dayKey()) throw new ApiError(400, 'Attendance cannot be marked for a future day.');
  const entries = Array.isArray(body.entries) ? body.entries.slice(0, 500) : [];
  if (!entries.length) throw new ApiError(400, 'Nothing to save.');
  const ids = entries.map((e) => e.staff).filter(isId);
  const staff = await Staff.find({ _id: { $in: ids } }).lean();
  const known = new Map(staff.map((s) => [String(s._id), s]));
  const by = byNameOf(user);
  const ops = [];
  const errors = [];
  for (const e of entries) {
    const s = known.get(String(e.staff));
    if (!s) continue;
    if (!employedOn(s, day)) {
      errors.push(`${s.name} was not working here on that day.`);
      continue;
    }
    if (!e.status) {
      ops.push({ deleteOne: { filter: { staff: s._id, day } } });
      continue;
    }
    if (!ATT_STATUSES.includes(e.status)) {
      errors.push(`Unknown attendance for ${s.name}.`);
      continue;
    }
    ops.push({
      updateOne: {
        filter: { staff: s._id, day },
        update: { $set: { status: e.status, note: str(e.note, 200), markedBy: by, date: dayDate(day) } },
        upsert: true,
      },
    });
  }
  if (errors.length) throw new ApiError(400, 'Could not save attendance', errors);
  if (ops.length) await Attendance.bulkWrite(ops, { ordered: false });
  return dayAttendance({ date: day });
};

/** A month of attendance: per worker, the status for each day and the totals. */
const monthAttendance = async (query = {}) => {
  const month = parseMonth(query.month);
  const days = monthDays(month);
  const filter = { $or: [{ isActive: true }, { leftDate: { $gte: dayDate(days[0]) } }] };
  if (query.staff) {
    if (!isId(query.staff)) throw new ApiError(404, 'Staff not found');
    filter._id = query.staff;
    delete filter.$or;
  }
  const staff = (await Staff.find(filter).sort({ name: 1 }).lean()).filter((s) => days.some((d) => employedOn(s, d)) || query.staff);
  const records = await Attendance.find({ staff: { $in: staff.map((s) => s._id) }, day: { $gte: days[0], $lte: days[days.length - 1] } }).lean();
  return {
    month,
    days,
    today: dayKey(),
    rows: staff.map((s) => {
      const mine = records.filter((r) => String(r.staff) === String(s._id));
      const daysMap = Object.fromEntries(mine.map((r) => [r.day, r.status]));
      const notes = Object.fromEntries(mine.filter((r) => r.note).map((r) => [r.day, r.note]));
      return {
        staff: { _id: s._id, name: s.name, staffRole: s.staffRole, designation: s.designation, joinDate: s.joinDate, leftDate: s.leftDate },
        days: daysMap,
        notes,
        summary: computeSalary(s, month, mine),
      };
    }),
  };
};

/* ─── Salary account ───────────────────────────────────── */
const monthRecords = (staffIds, month) => {
  const days = monthDays(month);
  return Attendance.find({ staff: { $in: staffIds }, day: { $gte: days[0], $lte: days[days.length - 1] } }).lean();
};

/** Salary sheet for a month: what each worker earned, what was given, what is left to pay. */
const salarySheet = async (query = {}) => {
  const month = parseMonth(query.month);
  const days = monthDays(month);
  const staff = (await Staff.find({ $or: [{ isActive: true }, { leftDate: { $gte: dayDate(days[0]) } }] }).sort({ name: 1 }).lean()).filter((s) => days.some((d) => employedOn(s, d)));
  const ids = staff.map((s) => s._id);
  const [records, txns, bal] = await Promise.all([
    monthRecords(ids, month),
    StaffTxn.find({ staff: { $in: ids }, month, status: 'ACTIVE' }).lean(),
    balances(ids),
  ]);
  const rows = staff.map((s) => {
    const mine = txns.filter((t) => String(t.staff) === String(s._id));
    const sum = (type) => r2(mine.filter((t) => t.type === type).reduce((a, t) => a + t.amount, 0));
    const salaryTxn = mine.find((t) => t.type === 'SALARY') || null;
    return {
      staff: { _id: s._id, name: s.name, staffRole: s.staffRole, designation: s.designation, payType: s.payType, salary: s.salary, phone: s.phone },
      calc: computeSalary(s, month, records.filter((r) => String(r.staff) === String(s._id))),
      salaryTxn,
      bonus: sum('BONUS'),
      deduction: sum('DEDUCTION'),
      advance: sum('ADVANCE'),
      paid: sum('PAYMENT'),
      balance: bal.get(String(s._id)) || 0,
    };
  });
  const total = (fn) => r2(rows.reduce((a, r) => a + fn(r), 0));
  return {
    month,
    rows,
    totals: {
      earned: total((r) => (r.salaryTxn ? r.salaryTxn.amount : r.calc.gross)),
      advance: total((r) => r.advance),
      paid: total((r) => r.paid),
      balance: total((r) => r.balance),
    },
  };
};

/** Add the month's salary to the worker's account (from attendance, or an amount the owner sets). */
const finalizeSalary = async (id, body = {}, user) => {
  const s = await findStaff(id);
  const month = parseMonth(body.month);
  if (month > monthKey()) throw new ApiError(400, 'That month has not started yet.');
  const existing = await StaffTxn.findOne({ staff: s._id, type: 'SALARY', month, status: 'ACTIVE' }).lean();
  if (existing) throw new ApiError(409, 'Salary for this month is already added. Remove that entry first to change it.');
  const calc = computeSalary(s, month, await monthRecords([s._id], month));
  let amount = calc.gross;
  if (body.amount !== undefined && body.amount !== '' && body.amount !== null) {
    amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0) throw new ApiError(400, 'Enter a valid salary amount.');
  }
  amount = r2(amount);
  if (amount <= 0) throw new ApiError(400, 'Salary for this month is ₹0 — nothing to add.');
  const lastDay = `${month}-${String(daysIn(month)).padStart(2, '0')}`;
  const date = month === monthKey() ? dayDate(dayKey()) : dayDate(lastDay);
  return StaffTxn.create({
    staff: s._id,
    type: 'SALARY',
    date,
    month,
    amount,
    note: str(body.note, 300),
    calc: { ...calc, changedByOwner: amount !== calc.gross },
    createdBy: byNameOf(user),
  });
};

/** Advance, salary payment, bonus or deduction. */
const addTxn = async (id, body = {}, user) => {
  const s = await findStaff(id);
  const type = body.type;
  if (!MANUAL_TXN_TYPES.includes(type)) throw new ApiError(400, 'Choose advance, payment, bonus or deduction.');
  const amount = r2(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) throw new ApiError(400, 'Enter an amount of at least ₹1.');
  const day = parseDayKey(body.date, 'Date') || dayKey();
  if (day > dayKey()) throw new ApiError(400, 'The date cannot be in the future.');
  const method = ['ADVANCE', 'PAYMENT'].includes(type) ? (METHODS.includes(body.method) ? body.method : 'CASH') : '';
  const month = body.month && MONTH_RE.test(String(body.month)) ? String(body.month) : day.slice(0, 7);
  return StaffTxn.create({ staff: s._id, type, date: dayDate(day), month, amount, method, note: str(body.note, 300), createdBy: byNameOf(user) });
};

const voidTxn = async (txnId, body = {}, user) => {
  if (!isId(txnId)) throw new ApiError(404, 'Entry not found');
  const t = await StaffTxn.findById(txnId);
  if (!t) throw new ApiError(404, 'Entry not found');
  if (t.status === 'VOID') throw new ApiError(400, 'This entry is already removed.');
  t.status = 'VOID';
  t.voidReason = str(body.reason, 300) || `Removed by ${byNameOf(user)}`;
  await t.save();
  return t;
};

/** Salary slip for one month (printable): attendance, salary worked out, money given. */
const salarySlip = async (id, query = {}) => {
  const s = await findStaff(id);
  const month = parseMonth(query.month);
  const days = monthDays(month);
  const [records, txns, before] = await Promise.all([
    monthRecords([s._id], month),
    StaffTxn.find({ staff: s._id, month, status: 'ACTIVE' }).sort({ date: 1, createdAt: 1 }).lean(),
    StaffTxn.find({ staff: s._id, status: 'ACTIVE', month: { $lt: month } }).select('type amount').lean(),
  ]);
  const opening = r2(before.reduce((a, t) => a + SIGN[t.type] * t.amount, 0));
  const net = r2(txns.reduce((a, t) => a + SIGN[t.type] * t.amount, 0));
  const salaryTxn = txns.find((t) => t.type === 'SALARY') || null;
  return {
    staff: shape(s),
    month,
    days,
    attendance: Object.fromEntries(records.map((r) => [r.day, r.status])),
    calc: salaryTxn?.calc || computeSalary(s, month, records),
    salaryTxn,
    txns,
    opening,
    closing: r2(opening + net),
  };
};

/* ─── For the logged-in worker ─────────────────────────── */
/** What a staff login sees about themselves: profile, this month's attendance and their account. */
const myProfile = async (user) => {
  if (!user || user.role !== 'staff' || !user.staffProfile) return { owner: user && user.role !== 'staff', staff: null, permissions: user?.permissions || [] };
  const s = await Staff.findById(user.staffProfile).lean();
  if (!s) return { owner: false, staff: null, permissions: user.permissions || [] };
  const month = monthKey();
  const [records, bal] = await Promise.all([monthRecords([s._id], month), balances([s._id])]);
  return {
    owner: false,
    permissions: user.permissions || [],
    staff: { _id: s._id, name: s.name, phone: s.phone, staffRole: s.staffRole, designation: s.designation },
    month,
    today: records.find((r) => r.day === dayKey())?.status || '',
    attendance: Object.fromEntries(records.map((r) => [r.day, r.status])),
    summary: computeSalary(s, month, records),
    balance: bal.get(String(s._id)) || 0,
  };
};

module.exports = {
  ATT_STATUSES,
  TXN_TYPES,
  dayKey,
  monthKey,
  computeSalary,
  listStaff,
  createStaff,
  updateStaff,
  getStaff,
  setLogin,
  removeLogin,
  dayAttendance,
  markAttendance,
  monthAttendance,
  salarySheet,
  finalizeSalary,
  addTxn,
  voidTxn,
  salarySlip,
  myProfile,
  findStaff,
};
