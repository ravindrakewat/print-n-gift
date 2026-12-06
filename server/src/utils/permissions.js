/**
 * What a staff login may open in the admin panel. The owner (role "admin") can do
 * everything; staff (role "staff") only what their permissions list allows.
 */
const PERMISSIONS = Object.freeze([
  'dashboard', // dashboard, sales reports, online payments overview
  'enquiries', // enquiries / custom orders and their payments
  'jobs', // all printing + installation jobs
  'jobs.own', // only jobs given to this person (or their team)
  'billing', // make bills, customer accounts, record payments, payment links
  'billing.manage', // cancel bills, remove payments, money totals, exports
  'catalog', // products, categories, banners, reviews
  'orders', // online shop orders, shipments, invoices, store customers, coupons
  'attendance', // mark everyone's attendance
]);

/** Ready-made sets for each kind of worker; the owner can change them per person. */
const ROLE_PRESETS = Object.freeze({
  MANAGER: ['dashboard', 'enquiries', 'jobs', 'billing', 'billing.manage', 'catalog', 'orders', 'attendance'],
  COUNTER: ['enquiries', 'jobs', 'billing'],
  DESIGNER: ['enquiries', 'jobs'],
  PRINTER: ['jobs'],
  FITTER: ['jobs.own'],
  HELPER: ['jobs.own'],
  OTHER: [],
});
const STAFF_ROLES = Object.freeze(Object.keys(ROLE_PRESETS));

const cleanPermissions = (list) => [...new Set((Array.isArray(list) ? list : []).filter((p) => PERMISSIONS.includes(p)))];

/** True when the user may use an area. Owner: always. Staff: when any listed permission is held. */
const can = (user, ...perms) => {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'ADMIN') return true;
  if (user.role !== 'staff') return false;
  const mine = user.permissions || [];
  return perms.some((p) => mine.includes(p));
};

const isOwner = (user) => Boolean(user && (user.role === 'admin' || user.role === 'ADMIN'));

module.exports = { PERMISSIONS, ROLE_PRESETS, STAFF_ROLES, cleanPermissions, can, isOwner };
