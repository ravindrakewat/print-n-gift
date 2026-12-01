const { Enquiry, StoreSettings } = require('../models');
const ApiError = require('../utils/ApiError');
const { createNotification } = require('./notificationService');

/**
 * Workshop and installation tracking for confirmed work: the printing stage on the machine,
 * the site visit, and the installation by a team (hoardings, boards). Customer-facing steps
 * are added to the enquiry timeline.
 */

const STAGE_NOTES = {
  WAITING: 'Design approved — in the printing queue',
  PRINTING: 'Printing started',
  PRINTED: 'Printing done',
  FITTING: 'Framing / fitting in progress',
  READY: 'Ready',
};
const OPEN_BEFORE_PRODUCTION = ['NEW', 'CONTACTED', 'DESIGNING', 'QUOTED', 'CONFIRMED'];
const MAX_PHOTOS = 8;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const byNameOf = (admin) => (admin ? `${admin.firstName || ''} ${admin.lastName || ''}`.trim() || 'Admin' : 'Admin');
const dayLabel = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

const findEnquiry = async (enquiryNumber) => {
  const e = await Enquiry.findOne({ enquiryNumber: String(enquiryNumber || '').toUpperCase() });
  if (!e) throw new ApiError(404, 'Enquiry not found');
  return e;
};

/** A YYYY-MM-DD (or ISO) date → Date at noon IST, so the day never shifts between time zones. */
const parseDay = (value, label, errors) => {
  if (value === null || value === '') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  const d = m ? new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00+05:30`) : new Date(value);
  if (Number.isNaN(d.getTime())) {
    errors.push(`${label} is not a valid date.`);
    return undefined;
  }
  return d;
};

const notifyCustomer = (e, title, message) =>
  e.user
    ? createNotification({ user: e.user, title, message, type: 'ENQUIRY_UPDATE', referenceId: `enquiry:${e.enquiryNumber}:${e.timeline.length}` }).catch(() => {})
    : null;

/**
 * Update the job: signage details, printing stage, site visit and installation.
 * Body (all optional): { signage: {...}, stage, siteVisitDate, install: { needed, status, date, time, teamId, note } }
 */
const updateWork = async (enquiryNumber, body = {}, admin) => {
  const e = await findEnquiry(enquiryNumber);
  const errors = [];
  const byName = byNameOf(admin);
  const timeline = [];
  if (!e.work) e.work = {};

  // Size / site details (admin can correct what the customer sent, or fill it in).
  if (body.signage && typeof body.signage === 'object') {
    const s = body.signage;
    const num = (v, label, max) => {
      if (v === undefined) return undefined;
      if (v === null || v === '') return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0 || n > max) {
        errors.push(`${label} must be between 0 and ${max}.`);
        return undefined;
      }
      return Math.round(n * 100) / 100;
    };
    const width = num(s.width, 'Width', 1000);
    const height = num(s.height, 'Height', 1000);
    const quantity = num(s.quantity, 'Quantity', 1000);
    if (width !== undefined) e.set('signage.width', width);
    if (height !== undefined) e.set('signage.height', height);
    if (quantity !== undefined) e.set('signage.quantity', quantity === null ? null : Math.round(quantity));
    if (typeof s.material === 'string') e.set('signage.material', str(s.material, 80));
    if (typeof s.siteAddress === 'string') e.set('signage.siteAddress', str(s.siteAddress, 300));
    if (typeof s.mapLink === 'string') {
      const link = str(s.mapLink, 500);
      if (link && !/^https:\/\/[^\s]+$/i.test(link)) errors.push('Map link must start with https://');
      else e.set('signage.mapLink', link);
    }
    const w = e.signage?.width;
    const h = e.signage?.height;
    e.set('signage.sqft', w && h ? Math.round(w * h * (e.signage.quantity || 1) * 100) / 100 : null);
  }

  // Printing stage.
  if (body.stage !== undefined) {
    if (!Enquiry.PRODUCTION_STAGES.includes(body.stage)) errors.push('Unknown printing stage.');
    else if (body.stage !== e.work.stage) {
      e.work.stage = body.stage;
      e.work.stageAt = new Date();
      if (STAGE_NOTES[body.stage]) timeline.push({ note: STAGE_NOTES[body.stage], visible: true });
      if (body.stage !== 'NOT_STARTED' && OPEN_BEFORE_PRODUCTION.includes(e.status)) e.status = 'IN_PRODUCTION';
    }
  }

  if (body.siteVisitDate !== undefined) {
    const d = parseDay(body.siteVisitDate, 'Site visit date', errors);
    if (d !== undefined) {
      const changed = String(d?.getTime()) !== String(e.work.siteVisitDate?.getTime());
      e.work.siteVisitDate = d;
      if (d && changed) timeline.push({ note: `Site visit planned on ${dayLabel(d)}`, visible: true });
    }
  }

  // Installation.
  const ins = body.install && typeof body.install === 'object' ? body.install : null;
  if (ins) {
    if (ins.needed !== undefined) {
      const needed = ins.needed === true;
      e.set('signage.needsInstallation', needed);
      if (!needed) e.work.installStatus = 'NOT_NEEDED';
      else if (e.work.installStatus === 'NOT_NEEDED') e.work.installStatus = 'TO_SCHEDULE';
    }
    if (ins.teamId !== undefined) {
      if (!ins.teamId) {
        e.work.teamId = '';
        e.work.teamName = '';
        e.work.teamPhone = '';
      } else {
        const settings = await StoreSettings.findOne().select('teams').lean();
        const team = (settings?.teams || []).find((t) => String(t._id) === String(ins.teamId));
        if (!team) errors.push('That team no longer exists. Refresh the page.');
        else {
          e.work.teamId = String(team._id);
          e.work.teamName = team.name;
          e.work.teamPhone = team.leaderPhone || '';
        }
      }
    }
    if (ins.date !== undefined) {
      const d = parseDay(ins.date, 'Installation date', errors);
      if (d !== undefined) e.work.installDate = d;
    }
    if (typeof ins.time === 'string') e.work.installTime = str(ins.time, 40);
    if (typeof ins.note === 'string') e.work.installNote = str(ins.note, 1000);

    let nextStatus = ins.status;
    if (nextStatus !== undefined && !Enquiry.INSTALL_STATUSES.includes(nextStatus)) {
      errors.push('Unknown installation status.');
      nextStatus = undefined;
    }
    // Picking a date for a job waiting to be scheduled schedules it.
    if (!nextStatus && e.work.installDate && e.work.installStatus === 'TO_SCHEDULE' && (ins.date || ins.teamId)) nextStatus = 'SCHEDULED';
    if (nextStatus === 'SCHEDULED' && !e.work.installDate) errors.push('Pick the installation date first.');

    if (nextStatus && nextStatus !== e.work.installStatus) {
      e.work.installStatus = nextStatus;
      if (nextStatus !== 'NOT_NEEDED') e.set('signage.needsInstallation', true);
      if (nextStatus === 'SCHEDULED') {
        timeline.push({ note: `Installation scheduled on ${dayLabel(e.work.installDate)}${e.work.installTime ? `, ${e.work.installTime}` : ''}`, visible: true });
      }
      if (nextStatus === 'DONE') {
        e.work.installedAt = new Date();
        e.work.stage = 'READY';
        timeline.push({ note: 'Installation completed', visible: true });
        // Fully paid installed work is complete; otherwise the balance is still to be collected.
        if (e.quotedAmount != null && (e.amountPaid || 0) >= e.quotedAmount && e.status !== 'CANCELLED') {
          e.status = 'COMPLETED';
          e.closedAt = new Date();
        } else if (OPEN_BEFORE_PRODUCTION.includes(e.status)) e.status = 'IN_PRODUCTION';
      } else e.work.installedAt = null;
    } else if (e.work.installStatus === 'SCHEDULED' && (ins.date || ins.time)) {
      timeline.push({ note: `Installation moved to ${dayLabel(e.work.installDate)}${e.work.installTime ? `, ${e.work.installTime}` : ''}`, visible: true });
    }
  }

  if (errors.length) throw new ApiError(400, 'Could not update the job', errors);

  timeline.forEach((t) => e.timeline.push({ status: e.status, note: t.note, visibleToCustomer: t.visible, by: 'ADMIN', byName }));
  await e.save();
  if (timeline.length) notifyCustomer(e, `Order ${e.enquiryNumber}`, timeline.map((t) => t.note).join('. ').slice(0, 500));
  return e;
};

/** Add a photo of the finished installation (data URI, compressed in the browser). */
const addPhoto = async (enquiryNumber, body = {}) => {
  const e = await findEnquiry(enquiryNumber);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(typeof body.data === 'string' ? body.data : '');
  if (!m) throw new ApiError(400, 'Please choose a JPG, PNG or WebP photo.');
  const size = Math.floor((m[2].length * 3) / 4);
  if (size > MAX_PHOTO_BYTES) throw new ApiError(400, 'Photo is larger than 2 MB.');
  if ((e.work?.photos || []).length >= MAX_PHOTOS) throw new ApiError(400, `You can add up to ${MAX_PHOTOS} photos.`);
  e.work.photos.push({ name: str(body.name, 120), mime: m[1], size, data: body.data });
  await e.save();
  return e;
};

const removePhoto = async (enquiryNumber, photoId) => {
  const e = await findEnquiry(enquiryNumber);
  const before = e.work?.photos?.length || 0;
  e.work.photos = (e.work.photos || []).filter((p) => String(p._id) !== String(photoId));
  if (e.work.photos.length === before) throw new ApiError(404, 'Photo not found');
  await e.save();
  return e;
};

/**
 * Open work for the workshop and the teams: everything confirmed or in production, anything
 * with an installation to plan, and installations done in the last 7 days.
 */
const listJobs = async () => {
  const weekAgo = new Date(Date.now() - 7 * 864e5);
  const rows = await Enquiry.find({
    status: { $ne: 'CANCELLED' },
    $or: [
      { status: { $in: ['CONFIRMED', 'IN_PRODUCTION'] } },
      { 'work.stage': { $nin: ['NOT_STARTED', 'READY'] }, status: { $ne: 'COMPLETED' } },
      { 'work.installStatus': { $in: ['TO_SCHEDULE', 'SCHEDULED'] }, status: { $ne: 'COMPLETED' } },
      { 'work.siteVisitDate': { $gte: weekAgo }, status: { $nin: ['COMPLETED'] } },
      { 'work.installStatus': 'DONE', 'work.installedAt': { $gte: weekAgo } },
    ],
  })
    .select('enquiryNumber name phone status source items.name items.quantity items.customization message requiredBy quotedAmount amountPaid signage work.stage work.stageAt work.siteVisitDate work.installStatus work.installDate work.installTime work.teamId work.teamName work.teamPhone work.installNote work.installedAt createdAt')
    .sort({ requiredBy: 1, createdAt: 1 })
    .limit(500)
    .lean();
  const settings = await StoreSettings.findOne().select('teams').lean();
  return {
    jobs: rows.map((r) => ({ ...r, balanceDue: r.quotedAmount != null ? Math.max(0, r.quotedAmount - (r.amountPaid || 0)) : null })),
    teams: (settings?.teams || []).filter((t) => t.isActive !== false),
  };
};

module.exports = { updateWork, addPhoto, removePhoto, listJobs };
