const enquiryService = require('../services/enquiryService');
const { sendSuccess } = require('../utils/apiResponse');

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

// POST /api/enquiries  (guests and signed-in customers)
const createEnquiry = handle(async (req, res) => {
  const enquiry = await enquiryService.createEnquiry(req.body, req.user || null);
  return sendSuccess(res, 201, 'Enquiry received', {
    enquiryNumber: enquiry.enquiryNumber,
    status: enquiry.status,
    name: enquiry.name,
    phone: enquiry.phone,
    preferredContact: enquiry.preferredContact,
    items: enquiry.items.map(({ name, quantity }) => ({ name, quantity })),
    linkedToAccount: Boolean(enquiry.user),
  });
});

// GET /api/enquiries/mine
const getMyEnquiries = handle(async (req, res) => {
  const { enquiries, pagination } = await enquiryService.getMyEnquiries(req.user._id, req.query);
  return sendSuccess(res, 200, 'Enquiries fetched', enquiries, pagination);
});

// GET /api/enquiries/mine/:enquiryNumber
const getMyEnquiry = handle(async (req, res) => {
  const enquiry = await enquiryService.getMyEnquiry(req.user._id, req.params.enquiryNumber);
  return sendSuccess(res, 200, 'Enquiry fetched', enquiry);
});

// GET /api/admin/enquiries
const adminList = handle(async (req, res) => {
  const { enquiries, pagination, statusCounts } = await enquiryService.adminListEnquiries(req.query);
  return res.status(200).json({ success: true, message: 'Enquiries fetched', data: enquiries, pagination, statusCounts });
});

// GET /api/admin/enquiries/:enquiryNumber
const adminDetail = handle(async (req, res) => {
  // Pick up payments made through links (the webhook can't reach a local or firewalled server).
  await require('../services/enquiryPaymentService')
    .syncEnquiryPayments(req.params.enquiryNumber)
    .catch(() => {});
  const enquiry = await enquiryService.adminGetEnquiry(req.params.enquiryNumber);
  return sendSuccess(res, 200, 'Enquiry fetched', enquiry);
});

// PATCH /api/admin/enquiries/:enquiryNumber
const adminUpdate = handle(async (req, res) => {
  const enquiry = await enquiryService.adminUpdateEnquiry(req.params.enquiryNumber, req.body, req.user);
  return sendSuccess(res, 200, 'Enquiry updated', enquiry);
});

/* ─── Payments ─────────────────────────────────────────── */
const enquiryPayments = require('../services/enquiryPaymentService');

const withDetail = (fn, message) =>
  handle(async (req, res) => {
    const e = await fn(req);
    const detail = await enquiryService.adminGetEnquiry(e.enquiryNumber);
    return sendSuccess(res, 200, message, detail);
  });

// POST /api/admin/enquiries/:enquiryNumber/payment-links
const adminCreatePaymentLink = withDetail((req) => enquiryPayments.createPaymentLink(req.params.enquiryNumber, req.body, req.user), 'Payment link created');
// POST /api/admin/enquiries/:enquiryNumber/payments  (manual: UPI / cash / bank)
const adminRecordPayment = withDetail((req) => enquiryPayments.recordManualPayment(req.params.enquiryNumber, req.body, req.user), 'Payment recorded');
// POST /api/admin/enquiries/:enquiryNumber/payments/:paymentId/cancel
const adminCancelPaymentLink = withDetail((req) => enquiryPayments.cancelPaymentLink(req.params.enquiryNumber, req.params.paymentId, req.user), 'Payment link cancelled');
// POST /api/admin/enquiries/:enquiryNumber/payments/sync
const adminSyncPayments = withDetail(async (req) => (await enquiryPayments.syncEnquiryPayments(req.params.enquiryNumber)).enquiry, 'Payment status refreshed');

// POST /api/admin/enquiries  (walk-in order created by the team)
const adminCreateWalkIn = handle(async (req, res) => {
  const e = await enquiryService.createWalkInOrder(req.body, req.user);
  const detail = await enquiryService.adminGetEnquiry(e.enquiryNumber);
  return sendSuccess(res, 201, 'Walk-in order created', detail);
});

/* ─── Jobs: printing + installation ─────────────────────── */
const jobs = require('../services/jobService');
// PATCH /api/admin/enquiries/:enquiryNumber/work
const adminUpdateWork = withDetail((req) => jobs.updateWork(req.params.enquiryNumber, req.body, req.user), 'Job updated');
// POST /api/admin/enquiries/:enquiryNumber/work/photos
const adminAddWorkPhoto = withDetail((req) => jobs.addPhoto(req.params.enquiryNumber, req.body), 'Photo added');
// DELETE /api/admin/enquiries/:enquiryNumber/work/photos/:photoId
const adminRemoveWorkPhoto = withDetail((req) => jobs.removePhoto(req.params.enquiryNumber, req.params.photoId), 'Photo removed');
// GET /api/admin/jobs
const adminListJobs = handle(async (req, res) => {
  const { jobs: rows, teams } = await jobs.listJobs();
  return res.status(200).json({ success: true, message: 'Jobs fetched', data: rows, teams });
});

// GET /api/admin/enquiry-payments  (history across all enquiries + summary)
const adminPaymentHistory = handle(async (req, res) => {
  const [list, summary] = await Promise.all([enquiryPayments.listPayments(req.query), enquiryPayments.paymentSummary()]);
  return res.status(200).json({ success: true, message: 'Payments fetched', data: list.rows, pagination: list.pagination, totals: list.totals, byMethod: list.byMethod, summary });
});

// GET /api/admin/enquiry-payments/export  (CSV download)
const adminPaymentExport = handle(async (req, res) => {
  const csv = await enquiryPayments.exportPaymentsCsv(req.query);
  const stamp = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="print-n-gift-payments-${stamp}.csv"` });
  return res.send(csv);
});

// POST /api/enquiries/payment-callback  (customer returned from Razorpay; signature-verified)
const paymentCallback = handle(async (req, res) => {
  const result = await enquiryPayments.handlePaymentCallback(req.body);
  return sendSuccess(res, 200, 'Payment status', result);
});

module.exports = {
  createEnquiry,
  getMyEnquiries,
  getMyEnquiry,
  adminList,
  adminDetail,
  adminUpdate,
  adminCreatePaymentLink,
  adminRecordPayment,
  adminCancelPaymentLink,
  adminSyncPayments,
  adminPaymentHistory,
  adminCreateWalkIn,
  adminPaymentExport,
  paymentCallback,
  adminUpdateWork,
  adminAddWorkPhoto,
  adminRemoveWorkPhoto,
  adminListJobs,
};
