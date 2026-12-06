const ApiError = require('../utils/ApiError');
const { can, isOwner } = require('../utils/permissions');

/**
 * Admin API access for staff logins. The owner passes straight through. For staff, the
 * first rule matching the request decides which permission is needed; anything without a
 * rule is for the owner only (deny by default).
 * Paths are relative to /api/admin.
 */
const RULES = [
  // Jobs (fitters with "jobs.own" are limited to their own jobs inside the service).
  [/^\/jobs$/, ['GET'], ['jobs', 'jobs.own']],
  [/^\/enquiries\/[^/]+\/work(\/|$)/, null, ['jobs', 'jobs.own']],
  [/^\/enquiries\/[^/]+$/, ['GET'], ['enquiries', 'jobs', 'jobs.own']], // job card; own-jobs checked in the controller
  // Enquiries and their payments.
  [/^\/enquiries(\/|$)/, null, ['enquiries']],
  [/^\/enquiry-payments(\/|$)/, null, ['enquiries']],
  // Billing: money totals, exports, cancelling and removing need "billing.manage".
  [/^\/billing\/summary$/, ['GET'], ['billing.manage']],
  [/^\/billing\/bills\/export$/, ['GET'], ['billing.manage']],
  [/^\/billing\/payments$/, ['GET'], ['billing.manage']],
  [/^\/billing\/payments\/export$/, ['GET'], ['billing.manage']],
  [/^\/billing\/bills\/[^/]+\/cancel$/, ['POST'], ['billing.manage']],
  [/^\/billing\/payments\/[^/]+\/void$/, ['POST'], ['billing.manage']],
  [/^\/billing(\/|$)/, null, ['billing']],
  // Shop catalogue and online orders.
  [/^\/(products|inventory|reviews|banners)(\/|$)/, null, ['catalog']],
  [/^\/(orders|shipments|invoices|customers|coupons)(\/|$)/, null, ['orders']],
  [/^\/(dashboard|reports|payments)(\/|$)/, ['GET'], ['dashboard']],
  // Attendance can be given to a manager; everything else about staff is the owner's.
  [/^\/staff\/me$/, ['GET'], ['*']],
  [/^\/staff\/attendance(\/|$)/, null, ['attendance']],
  // Bill / enquiry screens read the shop settings (name, GSTIN, bank details); only the owner changes them.
  [/^\/settings$/, ['GET'], ['billing', 'enquiries', 'jobs', 'jobs.own']],
];

const staffGate = (req, res, next) => {
  if (isOwner(req.user)) return next();
  if (!req.user || req.user.role !== 'staff') return next(new ApiError(403, 'Forbidden'));
  const path = req.path;
  const rule = RULES.find(([re, methods]) => re.test(path) && (!methods || methods.includes(req.method)));
  if (rule && (rule[2].includes('*') || can(req.user, ...rule[2]))) return next();
  return next(new ApiError(403, 'You do not have access to this. Ask the owner.'));
};

/** For routes outside /api/admin (products, categories…): owner, or staff with a permission. */
const allow = (...perms) => (req, res, next) => (can(req.user, ...perms) ? next() : next(new ApiError(403, 'You do not have access to this. Ask the owner.')));

module.exports = { staffGate, allow, RULES };
