const staffService = require('../services/staffService');
const jobService = require('../services/jobService');
const { sendSuccess } = require('../utils/apiResponse');

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/staff/me  (any login: who am I, my attendance and account)
const me = handle(async (req, res) => sendSuccess(res, 200, 'Profile fetched', await staffService.myProfile(req.user)));

// GET /api/admin/staff
const list = handle(async (req, res) => sendSuccess(res, 200, 'Staff fetched', await staffService.listStaff(req.query)));
// POST /api/admin/staff
const create = handle(async (req, res) => sendSuccess(res, 201, 'Staff added', await staffService.createStaff(req.body)));
// GET /api/admin/staff/:id
const get = handle(async (req, res) => sendSuccess(res, 200, 'Staff fetched', await staffService.getStaff(req.params.id)));
// PATCH /api/admin/staff/:id
const update = handle(async (req, res) => {
  await staffService.updateStaff(req.params.id, req.body);
  return sendSuccess(res, 200, 'Staff updated', await staffService.getStaff(req.params.id));
});
// PUT /api/admin/staff/:id/login  { password?, permissions? }
const setLogin = handle(async (req, res) => {
  await staffService.setLogin(req.params.id, req.body);
  return sendSuccess(res, 200, 'Login saved', await staffService.getStaff(req.params.id));
});
// DELETE /api/admin/staff/:id/login
const removeLogin = handle(async (req, res) => {
  await staffService.removeLogin(req.params.id);
  return sendSuccess(res, 200, 'Login turned off', await staffService.getStaff(req.params.id));
});

// GET /api/admin/staff/attendance?date=YYYY-MM-DD
const dayAttendance = handle(async (req, res) => sendSuccess(res, 200, 'Attendance fetched', await staffService.dayAttendance(req.query)));
// PUT /api/admin/staff/attendance  { date, entries: [{ staff, status, note }] }
const markAttendance = handle(async (req, res) => sendSuccess(res, 200, 'Attendance saved', await staffService.markAttendance(req.body, req.user)));
// GET /api/admin/staff/attendance/month?month=YYYY-MM[&staff=id]
const monthAttendance = handle(async (req, res) => sendSuccess(res, 200, 'Attendance fetched', await staffService.monthAttendance(req.query)));

// GET /api/admin/staff/salary?month=YYYY-MM
const salarySheet = handle(async (req, res) => sendSuccess(res, 200, 'Salary sheet fetched', await staffService.salarySheet(req.query)));
// POST /api/admin/staff/:id/salary  { month, amount?, note? }
const finalizeSalary = handle(async (req, res) => sendSuccess(res, 201, 'Salary added', await staffService.finalizeSalary(req.params.id, req.body, req.user)));
// POST /api/admin/staff/:id/txns  { type, amount, date, method, note }
const addTxn = handle(async (req, res) => sendSuccess(res, 201, 'Entry added', await staffService.addTxn(req.params.id, req.body, req.user)));
// POST /api/admin/staff/txns/:txnId/void  { reason }
const voidTxn = handle(async (req, res) => sendSuccess(res, 200, 'Entry removed', await staffService.voidTxn(req.params.txnId, req.body, req.user)));
// GET /api/admin/staff/:id/slip?month=YYYY-MM
const slip = handle(async (req, res) => sendSuccess(res, 200, 'Salary slip', await staffService.salarySlip(req.params.id, req.query)));
// GET /api/admin/staff/:id/jobs?month=YYYY-MM
const jobs = handle(async (req, res) => {
  const s = await staffService.findStaff(req.params.id);
  return sendSuccess(res, 200, 'Jobs fetched', await jobService.staffJobs(s, req.query));
});

module.exports = { me, list, create, get, update, setLogin, removeLogin, dayAttendance, markAttendance, monthAttendance, salarySheet, finalizeSalary, addTxn, voidTxn, slip, jobs };
