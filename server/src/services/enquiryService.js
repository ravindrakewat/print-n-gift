const crypto = require('crypto');
const mongoose = require('mongoose');
const { Enquiry, Product, Cart, StoreSettings } = require('../models');
const ApiError = require('../utils/ApiError');
const { createNotification } = require('./notificationService');
const { sendEnquiryAlertEmail, sendEnquiryReceivedEmail, sendEnquiryUpdateEmail } = require('./emailService');
const { searchTerm, oneOf, parsePagination, paginationMeta } = require('../utils/queryHelpers');

const MAX_ITEMS = 20;
const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // per decoded image
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

/** Customer-facing wording for each status. Admin sees the same labels. */
const STATUS_LABELS = Object.freeze({
  NEW: 'Received',
  CONTACTED: 'We contacted you',
  DESIGNING: 'Design in progress',
  QUOTED: 'Quote shared',
  CONFIRMED: 'Order confirmed',
  IN_PRODUCTION: 'In production',
  DISPATCHED: 'Dispatched',
  COMPLETED: 'Completed',
  CANCELLED: 'Closed',
});
const CLOSED_STATUSES = ['COMPLETED', 'CANCELLED'];

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Indian mobile numbers: 10 digits starting 6-9, optionally prefixed by +91 / 91 / 0. */
const normalizePhone = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(local) ? local : '';
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const generateEnquiryNumber = () => {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `ENQ-${ymd}-${crypto.randomInt(1000, 10000)}`;
};

const parseAttachment = (raw, index, errors) => {
  if (!raw || typeof raw !== 'object') {
    errors.push(`Attachment ${index + 1} is invalid.`);
    return null;
  }
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(typeof raw.data === 'string' ? raw.data : '');
  if (!m || !ALLOWED_MIME.includes(m[1])) {
    errors.push(`Attachment ${index + 1} must be a JPG, PNG or WebP image.`);
    return null;
  }
  const size = Math.floor((m[2].length * 3) / 4);
  if (size > MAX_ATTACHMENT_BYTES) {
    errors.push(`Attachment ${index + 1} is larger than 2 MB.`);
    return null;
  }
  return { name: str(raw.name, 120), mime: m[1], size, data: raw.data };
};

/** Marketing attribution sent by the storefront (UTM tags, ad click ids). Plain strings only. */
const ATTRIBUTION_KEYS = ['utmSource', 'utmMedium', 'utmCampaign', 'utmContent', 'utmTerm', 'fbclid', 'gclid', 'landingPage', 'referrer'];
const parseAttribution = (raw) => {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(ATTRIBUTION_KEYS.map((k) => [k, str(raw[k], 300)]).filter(([, v]) => v));
};

/**
 * Hoarding / board details: size in feet, quantity, material and the site for installation.
 * Returns null when nothing was sent.
 */
const parseSignage = (raw, errors) => {
  if (!raw || typeof raw !== 'object') return null;
  const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
  const width = num(raw.width);
  const height = num(raw.height);
  const quantity = num(raw.quantity) ?? 1;
  if (width !== null && (!Number.isFinite(width) || width <= 0 || width > 1000)) errors.push('Width must be between 0.5 and 1000 feet.');
  if (height !== null && (!Number.isFinite(height) || height <= 0 || height > 1000)) errors.push('Height must be between 0.5 and 1000 feet.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) errors.push('Number of boards must be between 1 and 1000.');
  let mapLink = str(raw.mapLink, 500);
  if (mapLink && !/^https:\/\/[^\s]+$/i.test(mapLink)) {
    errors.push('Map link must start with https://');
    mapLink = '';
  }
  const round = (n) => Math.round(n * 100) / 100;
  const ok = (n) => Number.isFinite(n) && n > 0 && n <= 1000;
  return {
    material: str(raw.material, 80),
    width: ok(width) ? round(width) : null,
    height: ok(height) ? round(height) : null,
    quantity: Number.isInteger(quantity) && quantity >= 1 ? Math.min(quantity, 1000) : 1,
    sqft: ok(width) && ok(height) ? round(width * height * (Number.isInteger(quantity) ? quantity : 1)) : null,
    needsInstallation: raw.needsInstallation === true || raw.needsInstallation === 'true',
    siteAddress: str(raw.siteAddress, 300),
    mapLink,
  };
};

/**
 * Validate and normalise an enquiry submission. Throws ApiError(400) listing every problem,
 * so the form can show them all at once.
 */
const validateInput = (body = {}) => {
  const errors = [];
  const name = str(body.name, 80);
  const phone = normalizePhone(body.phone);
  const email = str(body.email, 120).toLowerCase();
  const preferredContact = oneOf(body.preferredContact, Enquiry.CONTACT_METHODS) || 'WHATSAPP';
  const pincode = str(body.pincode, 6);
  const message = str(body.message, 2000);

  if (name.length < 2) errors.push('Please enter your name.');
  if (!phone) errors.push('Please enter a valid 10-digit mobile number.');
  if (email && !EMAIL_RE.test(email)) errors.push('Please enter a valid email address.');
  if (preferredContact === 'EMAIL' && !email) errors.push('Add your email address so we can reply by email.');
  if (pincode && !/^\d{6}$/.test(pincode)) errors.push('Pincode must be 6 digits.');

  let requiredBy = null;
  if (body.requiredBy) {
    const date = new Date(body.requiredBy);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (Number.isNaN(date.getTime())) errors.push('Required-by date is not valid.');
    else if (date < today) errors.push('Required-by date cannot be in the past.');
    else requiredBy = date;
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length > MAX_ITEMS) errors.push(`You can include up to ${MAX_ITEMS} products in one enquiry.`);
  const items = [];
  rawItems.slice(0, MAX_ITEMS).forEach((it, i) => {
    const productId = it && typeof it.productId === 'string' ? it.productId : '';
    const quantity = Number.parseInt(it?.quantity, 10);
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      errors.push(`Product ${i + 1} is not valid.`);
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
      errors.push(`Quantity for product ${i + 1} must be between 1 and 100000.`);
      return;
    }
    items.push({ productId, quantity, customization: str(it.customization, 1000) });
  });

  // A quick enquiry (name + mobile, e.g. from an ad) is a request to be contacted; no
  // description is needed.
  const isQuick = body.source === 'QUICK';
  const isWalkIn = body.source === 'WALK_IN';
  const signage = parseSignage(body.signage, errors);
  // A hoarding enquiry with a size is a description in itself.
  const hasSignageSpec = Boolean(signage && (signage.sqft || signage.material));
  if (hasSignageSpec) {
    // nothing more needed
  } else if (isWalkIn && !items.length && message.length < 3) {
    errors.push('Add a product or describe the item.');
  } else if (!items.length && message.length < 10 && !isQuick && !isWalkIn) {
    errors.push('Tell us what you would like made (at least a short description).');
  }
  const finalMessage = isQuick && !message ? 'Quick enquiry — please contact me.' : message;

  const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
  if (rawAttachments.length > MAX_ATTACHMENTS) errors.push(`You can attach up to ${MAX_ATTACHMENTS} images.`);
  const attachments = rawAttachments
    .slice(0, MAX_ATTACHMENTS)
    .map((a, i) => parseAttachment(a, i, errors))
    .filter(Boolean);

  if (errors.length) throw new ApiError(400, 'Please check your enquiry', errors);

  return {
    name,
    phone,
    email,
    preferredContact,
    city: str(body.city, 80),
    pincode,
    message: finalMessage,
    requiredBy,
    budget: str(body.budget, 60),
    items,
    attachments,
    source: oneOf(body.source, ['PRODUCT', 'CART', 'GENERAL', 'QUICK', 'WALK_IN', 'SIGNAGE']) || (items.length ? 'PRODUCT' : 'GENERAL'),
    attribution: parseAttribution(body.attribution),
    ...(signage
      ? { signage, work: { installStatus: signage.needsInstallation ? 'TO_SCHEDULE' : 'NOT_NEEDED' } }
      : {}),
  };
};

const getSettings = async () => (await StoreSettings.findOne().lean()) || {};

/** Snapshot each product so the enquiry still reads correctly if the product changes later. */
const snapshotItems = async (inputItems, { includeHidden = false } = {}) => {
  if (!inputItems.length) return [];
  const ids = [...new Set(inputItems.map((i) => i.productId))];
  const products = await Product.find({ _id: { $in: ids }, ...(includeHidden ? {} : { isActive: true }) }).select('name slug sku thumbnail sellingPrice').lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const missing = inputItems.filter((i) => !byId.has(i.productId));
  if (missing.length) throw new ApiError(400, 'Please check your enquiry', ['One or more products are no longer available. Please refresh and try again.']);
  return inputItems.map((i) => {
      const p = byId.get(i.productId);
      return {
        product: p._id,
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        thumbnail: /^https?:\/\//i.test(p.thumbnail || '') ? p.thumbnail : '',
        listedPrice: p.sellingPrice || 0,
        quantity: i.quantity,
        customization: i.customization,
      };
  });
};

/** Insert with a fresh enquiry number, retrying on the rare number collision. */
const insertEnquiry = async (doc) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await Enquiry.create({ ...doc, enquiryNumber: generateEnquiryNumber() });
    } catch (err) {
      if (err.code !== 11000 || attempt === 4) throw err;
    }
  }
  return null;
};

const createEnquiry = async (body, user = null) => {
  // Walk-in orders are created by the team in the admin panel, never from the storefront.
  const input = validateInput({ ...body, source: body?.source === 'WALK_IN' ? undefined : body?.source });
  const items = await snapshotItems(input.items);

  const doc = {
    ...input,
    items,
    user: user?._id || null,
    email: input.email || user?.email || '',
    timeline: [{ status: 'NEW', note: 'Enquiry received', by: 'CUSTOMER', byName: input.name }],
  };

  const enquiry = await insertEnquiry(doc);

  // Items sent from the cart have been handed over; empty the signed-in customer's cart.
  if (user && input.source === 'CART') {
    await Cart.updateOne({ user: user._id }, { $set: { items: [] } }).catch(() => {});
  }

  if (user) {
    await createNotification({
      user: user._id,
      title: 'Enquiry received',
      message: `We have received enquiry ${enquiry.enquiryNumber}. Our team will contact you soon.`,
      type: 'ENQUIRY_UPDATE',
      referenceId: `enquiry:${enquiry.enquiryNumber}:NEW`,
    });
  }

  // Emails are best-effort: an SMTP problem must never lose the enquiry.
  const settings = await getSettings();
  const alertTo = settings.enquiryAlertEmail || settings.supportEmail || process.env.ENQUIRY_ALERT_EMAIL || '';
  Promise.allSettled([
    alertTo ? sendEnquiryAlertEmail({ to: alertTo, enquiry }) : null,
    enquiry.email ? sendEnquiryReceivedEmail({ to: enquiry.email, enquiry, responseHours: settings.enquiryResponseHours || 24 }) : null,
  ]).then((results) =>
    results.forEach((r) => r.status === 'rejected' && console.error('[Enquiry] Email failed:', r.reason?.message || r.reason))
  );

  return enquiry;
};

/**
 * Walk-in order: a customer at the shop. The team enters the details, the agreed price and
 * any money taken there and then. The order starts as confirmed; a payment, if given, is
 * recorded like any other (and appears in the day's collection).
 */
const createWalkInOrder = async (body = {}, admin) => {
  const input = validateInput({ ...body, source: 'WALK_IN', preferredContact: body.preferredContact || 'CALL' });
  const items = await snapshotItems(input.items, { includeHidden: true });

  const errors = [];
  let quotedAmount = null;
  if (body.quotedAmount !== undefined && body.quotedAmount !== null && body.quotedAmount !== '') {
    quotedAmount = Math.round(Number(body.quotedAmount));
    if (!Number.isFinite(quotedAmount) || quotedAmount < 0 || quotedAmount > 10000000) errors.push('Total price must be a positive number.');
  }
  const pay = body.payment && Number(body.payment.amount) > 0 ? body.payment : null;
  if (pay && quotedAmount !== null && Number(pay.amount) > quotedAmount) errors.push('Payment received cannot be more than the total price.');
  if (errors.length) throw new ApiError(400, 'Please check the order', errors);

  const byName = admin ? `${admin.firstName || ''} ${admin.lastName || ''}`.trim() || 'Admin' : 'Admin';
  const enquiry = await insertEnquiry({
    ...input,
    items,
    quotedAmount,
    status: 'CONFIRMED',
    timeline: [{ status: 'CONFIRMED', note: 'Walk-in order created at the shop', by: 'ADMIN', byName }],
  });

  if (pay) {
    const total = quotedAmount;
    const purpose = total !== null && Number(pay.amount) >= total ? 'FULL' : 'ADVANCE';
    await require('./enquiryPaymentService').recordManualPayment(
      enquiry.enquiryNumber,
      { amount: pay.amount, method: pay.method || 'CASH', purpose, reference: pay.reference },
      admin
    );
  }
  return enquiry;
};

/** Shape an enquiry for the customer: hide internal notes and internal timeline entries. */
const toCustomerView = (e, { withAttachments = false } = {}) => ({
  _id: e._id,
  enquiryNumber: e.enquiryNumber,
  status: e.status,
  statusLabel: STATUS_LABELS[e.status],
  name: e.name,
  phone: e.phone,
  email: e.email,
  preferredContact: e.preferredContact,
  city: e.city,
  pincode: e.pincode,
  items: e.items,
  message: e.message,
  requiredBy: e.requiredBy,
  budget: e.budget,
  quotedAmount: e.quotedAmount,
  amountPaid: e.amountPaid || 0,
  balanceDue: e.quotedAmount != null ? Math.max(0, e.quotedAmount - (e.amountPaid || 0)) : null,
  payments: (e.payments || [])
    .filter((p) => p.status === 'PAID' || p.status === 'PENDING')
    .map((p) => ({
      _id: p._id,
      purpose: p.purpose,
      amount: p.amount,
      status: p.status,
      method: p.method,
      // Only an unexpired pending link is payable.
      payUrl: p.status === 'PENDING' && p.shortUrl && (!p.expiresAt || new Date(p.expiresAt) > new Date()) ? p.shortUrl : '',
      paidAt: p.paidAt,
      createdAt: p.createdAt,
    })),
  signage: e.signage?.sqft || e.signage?.material ? e.signage : null,
  work: e.work
    ? {
        stage: e.work.stage,
        installStatus: e.work.installStatus,
        installDate: e.work.installDate,
        installTime: e.work.installTime,
        installedAt: e.work.installedAt,
        photoCount: (e.work.photos || []).length,
        ...(withAttachments ? { photos: (e.work.photos || []).map(({ _id, mime, data }) => ({ _id, mime, data })) } : {}),
      }
    : null,
  attachmentCount: (e.attachments || []).length,
  ...(withAttachments ? { attachments: (e.attachments || []).map(({ _id, name, mime, data }) => ({ _id, name, mime, data })) } : {}),
  timeline: (e.timeline || []).filter((t) => t.visibleToCustomer !== false).map(({ status, note, at }) => ({ status, note, at })),
  createdAt: e.createdAt,
  updatedAt: e.updatedAt,
});

const getMyEnquiries = async (userId, query = {}) => {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 10, maxLimit: 50 });
  const filter = { user: userId };
  const [rows, total] = await Promise.all([
    Enquiry.find(filter).select('-attachments.data -work.photos.data -internalNotes').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Enquiry.countDocuments(filter),
  ]);
  return { enquiries: rows.map((e) => toCustomerView(e)), pagination: paginationMeta(total, page, limit) };
};

const getMyEnquiry = async (userId, enquiryNumber) => {
  const e = await Enquiry.findOne({ user: userId, enquiryNumber: String(enquiryNumber || '').toUpperCase() }).lean();
  if (!e) throw new ApiError(404, 'Enquiry not found');
  return toCustomerView(e, { withAttachments: true });
};

/* ─── Admin ─────────────────────────────────────────────── */

const SORTS = { oldest: { createdAt: 1 }, newest: { createdAt: -1 }, updated: { updatedAt: -1 } };

const adminListEnquiries = async (query = {}) => {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};
  const status = oneOf(query.status, [...Enquiry.STATUSES, 'OPEN']);
  if (status === 'OPEN') filter.status = { $nin: CLOSED_STATUSES };
  else if (status) filter.status = status;
  const term = searchTerm(query.search);
  if (term) {
    const re = new RegExp(term, 'i');
    filter.$or = [{ enquiryNumber: re }, { name: re }, { phone: re }, { email: re }, { 'items.name': re }, { city: re }, { 'signage.siteAddress': re }];
  }
  // Hoarding / signage work only.
  if (query.kind === 'SIGNAGE') {
    filter.$and = [{ $or: [{ source: 'SIGNAGE' }, { 'signage.sqft': { $gt: 0 } }, { 'signage.material': { $nin: ['', null] } }] }];
  }
  const sort = SORTS[oneOf(query.sort, Object.keys(SORTS))] || SORTS.newest;

  const [rows, total, counts] = await Promise.all([
    Enquiry.find(filter).select('-attachments.data -work.photos.data -timeline -internalNotes').sort(sort).skip(skip).limit(limit).lean(),
    Enquiry.countDocuments(filter),
    Enquiry.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  const statusCounts = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return {
    enquiries: rows.map((e) => ({ ...e, statusLabel: STATUS_LABELS[e.status], attachmentCount: (e.attachments || []).length, attachments: undefined })),
    pagination: paginationMeta(total, page, limit),
    statusCounts,
  };
};

const adminGetEnquiry = async (enquiryNumber) => {
  const e = await Enquiry.findOne({ enquiryNumber: String(enquiryNumber || '').toUpperCase() }).populate('user', 'firstName lastName email phone').lean();
  if (!e) throw new ApiError(404, 'Enquiry not found');
  const [previous, settings] = await Promise.all([
    Enquiry.countDocuments({ _id: { $ne: e._id }, phone: e.phone }),
    StoreSettings.findOne().select('teams').lean(),
  ]);
  return { ...e, statusLabel: STATUS_LABELS[e.status], previousEnquiries: previous, teams: (settings?.teams || []).filter((t) => t.isActive !== false) };
};

/**
 * Admin update: change status, record the quoted amount, add a note (shared with the customer
 * or kept internal), or edit internal notes. Every change is logged in the timeline.
 */
const adminUpdateEnquiry = async (enquiryNumber, body = {}, adminUser) => {
  const e = await Enquiry.findOne({ enquiryNumber: String(enquiryNumber || '').toUpperCase() });
  if (!e) throw new ApiError(404, 'Enquiry not found');

  const errors = [];
  const nextStatus = body.status === undefined ? undefined : oneOf(body.status, Enquiry.STATUSES);
  if (body.status !== undefined && !nextStatus) errors.push('Unknown status.');

  let quotedAmount;
  if (body.quotedAmount !== undefined) {
    if (body.quotedAmount === null || body.quotedAmount === '') quotedAmount = null;
    else {
      quotedAmount = Number(body.quotedAmount);
      if (!Number.isFinite(quotedAmount) || quotedAmount < 0 || quotedAmount > 10000000) errors.push('Quoted amount must be a positive number.');
    }
  }
  const note = str(body.note, 2000);
  const shareNote = body.shareWithCustomer !== false;
  if (errors.length) throw new ApiError(400, 'Could not update enquiry', errors);

  const byName = adminUser ? `${adminUser.firstName || ''} ${adminUser.lastName || ''}`.trim() : 'Admin';
  const changes = [];

  if (nextStatus && nextStatus !== e.status) {
    e.status = nextStatus;
    if (nextStatus === 'CONTACTED') e.lastContactedAt = new Date();
    e.closedAt = CLOSED_STATUSES.includes(nextStatus) ? new Date() : null;
    changes.push('status');
  }
  if (quotedAmount !== undefined && quotedAmount !== e.quotedAmount) {
    e.quotedAmount = quotedAmount;
    changes.push('quote');
  }
  if (typeof body.internalNotes === 'string') {
    e.internalNotes = body.internalNotes.slice(0, 5000);
    changes.push('internalNotes');
  }

  const customerFacing = changes.includes('status') || changes.includes('quote') || (note && shareNote);
  if (changes.includes('status') || changes.includes('quote') || note) {
    const parts = [];
    if (changes.includes('quote') && e.quotedAmount != null) parts.push(`Quote: ₹${e.quotedAmount.toLocaleString('en-IN')}`);
    if (note) parts.push(note);
    e.timeline.push({
      status: e.status,
      note: parts.join(' — '),
      visibleToCustomer: changes.includes('status') || changes.includes('quote') ? true : shareNote,
      by: 'ADMIN',
      byName,
    });
  }

  if (!changes.length && !note) throw new ApiError(400, 'Nothing to update');
  await e.save();

  if (customerFacing) {
    const label = STATUS_LABELS[e.status];
    const msgParts = [`Enquiry ${e.enquiryNumber}: ${label}.`];
    if (changes.includes('quote') && e.quotedAmount != null) msgParts.push(`Quoted price ₹${e.quotedAmount.toLocaleString('en-IN')}.`);
    if (note && shareNote) msgParts.push(note);
    const message = msgParts.join(' ').slice(0, 500);

    if (e.user) {
      await createNotification({
        user: e.user,
        title: `Enquiry update: ${label}`,
        message,
        type: 'ENQUIRY_UPDATE',
        referenceId: `enquiry:${e.enquiryNumber}:${e.timeline.length}`,
      });
    }
    if (e.email) {
      sendEnquiryUpdateEmail({ to: e.email, enquiry: e, statusLabel: label, message }).catch((err) =>
        console.error('[Enquiry] Update email failed:', err.message)
      );
    }
  }

  return adminGetEnquiry(e.enquiryNumber);
};

const countOpenEnquiries = async () => {
  const [fresh, open] = await Promise.all([
    Enquiry.countDocuments({ status: 'NEW' }),
    Enquiry.countDocuments({ status: { $nin: CLOSED_STATUSES } }),
  ]);
  return { newEnquiries: fresh, openEnquiries: open };
};

const LIGHT_FIELDS = 'enquiryNumber name phone status source message signage items.name items.quantity createdAt';
const recentEnquiries = (limit = 6) => Enquiry.find().select(LIGHT_FIELDS).sort({ createdAt: -1 }).limit(limit).lean();
/** Enquiries nobody has contacted yet, oldest first (they have waited longest). */
const waitingEnquiries = (limit = 8) => Enquiry.find({ status: 'NEW' }).select(LIGHT_FIELDS).sort({ createdAt: 1 }).limit(limit).lean();

module.exports = {
  STATUS_LABELS,
  normalizePhone,
  createEnquiry,
  createWalkInOrder,
  getMyEnquiries,
  getMyEnquiry,
  adminListEnquiries,
  adminGetEnquiry,
  adminUpdateEnquiry,
  countOpenEnquiries,
  recentEnquiries,
  waitingEnquiries,
};
