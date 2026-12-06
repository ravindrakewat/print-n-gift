/**
 * What a login may open in the admin panel. Mirrors server/src/utils/permissions.js — the
 * server is what actually enforces it; this only hides what would be refused anyway.
 */
export const PERMISSIONS = [
  ['dashboard', 'Dashboard and sales reports'],
  ['enquiries', 'Enquiries and their payments'],
  ['jobs', 'All jobs (printing + installation)'],
  ['jobs.own', 'Only jobs given to them'],
  ['billing', 'Make bills, customer accounts, record payments'],
  ['billing.manage', 'Cancel bills, remove payments, money totals, export'],
  ['catalog', 'Products, categories, banners, reviews'],
  ['orders', 'Online shop orders, customers, coupons'],
  ['attendance', 'Mark everyone’s attendance'],
];

export const ROLE_PRESETS = {
  MANAGER: ['dashboard', 'enquiries', 'jobs', 'billing', 'billing.manage', 'catalog', 'orders', 'attendance'],
  COUNTER: ['enquiries', 'jobs', 'billing'],
  DESIGNER: ['enquiries', 'jobs'],
  PRINTER: ['jobs'],
  FITTER: ['jobs.own'],
  HELPER: ['jobs.own'],
  OTHER: [],
};

export const STAFF_ROLES = [
  ['MANAGER', 'Manager'],
  ['COUNTER', 'Counter / billing'],
  ['DESIGNER', 'Designer'],
  ['PRINTER', 'Printer / machine'],
  ['FITTER', 'Fitter / installation'],
  ['HELPER', 'Helper'],
  ['OTHER', 'Other'],
];
export const ROLE_LABEL = Object.fromEntries(STAFF_ROLES);

export const isOwner = (user) => Boolean(user && (user.role === 'admin' || user.role === 'ADMIN'));
export const isStaff = (user) => Boolean(user && user.role === 'staff');
export const canEnterAdmin = (user) => isOwner(user) || isStaff(user);

/** Owner: everything. Staff: when any of the listed permissions is held. No list = owner only. */
export const can = (user, ...perms) => {
  if (isOwner(user)) return true;
  if (!isStaff(user) || !perms.length) return false;
  const mine = user.permissions || [];
  return perms.some((p) => mine.includes(p));
};

/** Admin pages and what they need (first match wins; anything else is for the owner). */
const PAGES = [
  ['/admin/me', ['*']],
  ['/admin/dashboard', ['dashboard']],
  ['/admin/enquiries/new', ['enquiries']],
  ['/admin/enquiries/', ['enquiries', 'jobs', 'jobs.own']],
  ['/admin/enquiries', ['enquiries']],
  ['/admin/jobs', ['jobs', 'jobs.own']],
  ['/admin/payments', ['dashboard']],
  ['/admin/receipts', ['billing.manage']],
  ['/admin/bills', ['billing']],
  ['/admin/parties', ['billing']],
  ['/admin/products', ['catalog']],
  ['/admin/categories', ['catalog']],
  ['/admin/banners', ['catalog']],
  ['/admin/reviews', ['catalog']],
  ['/admin/inventory', ['catalog']],
  ['/admin/customers', ['orders']],
  ['/admin/orders', ['orders']],
  ['/admin/shipments', ['orders']],
  ['/admin/invoices', ['orders']],
  ['/admin/coupons', ['orders']],
  ['/admin/reports', ['dashboard']],
  ['/admin/attendance', ['attendance']],
];

export const permsForPath = (path) => PAGES.find(([prefix]) => path === prefix || path.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) || (prefix.endsWith('/') && path.startsWith(prefix)))?.[1] || [];

export const canOpen = (user, path) => {
  if (isOwner(user)) return true;
  const perms = permsForPath(path);
  return perms.includes('*') ? isStaff(user) : can(user, ...perms);
};

/** Where a login lands when opening /admin. */
export const homePath = (user) => {
  if (isOwner(user) || can(user, 'dashboard')) return '/admin/dashboard';
  for (const [perm, path] of [['enquiries', '/admin/enquiries'], ['billing', '/admin/bills'], ['jobs', '/admin/jobs'], ['jobs.own', '/admin/jobs'], ['attendance', '/admin/attendance'], ['catalog', '/admin/products'], ['orders', '/admin/orders']]) {
    if (can(user, perm)) return path;
  }
  return '/admin/me';
};
