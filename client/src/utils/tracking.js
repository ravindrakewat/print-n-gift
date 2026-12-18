/**
 * Marketing helpers:
 *  - Attribution: remembers which ad / campaign brought the visitor (UTM tags, fbclid, gclid)
 *    so every enquiry shows where the lead came from.
 *  - Meta Pixel: ID from Admin → Settings (or VITE_META_PIXEL_ID), with standard events
 *    (PageView, ViewContent, AddToCart, Lead, Contact, Search, Purchase) for ad optimisation.
 *    No personal details (name, phone, email) are ever sent.
 */

const ATTR_KEY = 'png_attribution';
const ATTR_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PARAMS = { utm_source: 'utmSource', utm_medium: 'utmMedium', utm_campaign: 'utmCampaign', utm_content: 'utmContent', utm_term: 'utmTerm', fbclid: 'fbclid', gclid: 'gclid' };

const storage = {
  get() {
    try {
      const v = JSON.parse(localStorage.getItem(ATTR_KEY) || 'null');
      return v && Date.now() - (v.at || 0) < ATTR_TTL_MS ? v : null;
    } catch (_) {
      return null;
    }
  },
  set(v) {
    try {
      localStorage.setItem(ATTR_KEY, JSON.stringify(v));
    } catch (_) {}
  },
};

/** Call once on page load. An ad click (UTM/fbclid) always replaces older attribution. */
export const captureAttribution = () => {
  if (typeof window === 'undefined') return;
  const qs = new URLSearchParams(window.location.search);
  const fromUrl = {};
  Object.entries(PARAMS).forEach(([param, key]) => {
    const v = qs.get(param);
    if (v) fromUrl[key] = v.slice(0, 300);
  });
  const existing = storage.get();
  if (Object.keys(fromUrl).length || !existing) {
    let referrer = '';
    try {
      referrer = document.referrer && new URL(document.referrer).host !== window.location.host ? document.referrer.slice(0, 300) : '';
    } catch (_) {}
    storage.set({ ...fromUrl, landingPage: (window.location.pathname + window.location.search).slice(0, 300), referrer, at: Date.now() });
  }
};

/** Attribution to attach to an enquiry (without the internal timestamp). */
export const getAttribution = () => {
  const v = storage.get();
  if (!v) return undefined;
  const { at, ...rest } = v; // eslint-disable-line no-unused-vars
  return rest;
};

/* ─── Meta Pixel ───────────────────────────────────────── */
// Pixel ID: Admin → Settings wins; otherwise the build-time default (VITE_META_PIXEL_ID).
export const DEFAULT_PIXEL_ID = String(import.meta.env.VITE_META_PIXEL_ID || '').trim();

let pixelReady = false;
// Events fired before the store settings (with the pixel ID) have loaded — e.g. the landing
// page view of a visitor arriving from an ad. Sent once the pixel starts; dropped after 30 s.
const early = [];
const EARLY_LIMIT_MS = 30000;
const startedAt = Date.now();

const send = (event, params, eventID) => {
  const options = eventID ? { eventID } : undefined;
  if (params && options) window.fbq('track', event, params, options);
  else if (params) window.fbq('track', event, params);
  else if (options) window.fbq('track', event, {}, options);
  else window.fbq('track', event);
};

export const initMetaPixel = (pixelId) => {
  pixelId = String(pixelId || '').trim();
  if (pixelReady || !pixelId || typeof window === 'undefined' || !/^\d{10,20}$/.test(pixelId)) return;
  pixelReady = true;
  /* Standard Meta base code, written out so no inline <script> is needed. */
  const n = function (...args) {
    if (n.callMethod) n.callMethod(...args);
    else n.queue.push(args);
  };
  if (!window.fbq) {
    window.fbq = n;
    window._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    // React Router changes pages with history.pushState. The pixel would count each of those
    // as its own PageView on top of ours (see Tracking.jsx), so turn its automatic one off.
    n.disablePushState = true;
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    // Ad blockers often stop this script: the queue above simply stays unused, nothing breaks.
    s.onerror = () => {};
    document.head.appendChild(s);
  }
  try {
    // No automatic button-click events: they would also fire on private pages (shared bills,
    // password reset) whose URLs carry tokens. Only the events below are sent.
    window.fbq('set', 'autoConfig', false, pixelId);
    window.fbq('init', pixelId);
  } catch (_) {}
  early.splice(0).forEach(([event, params, eventID]) => {
    try {
      send(event, params, eventID);
    } catch (_) {}
  });
};

/* Guards against the same event twice: React Strict Mode runs effects twice in development,
   and a page can re-render or be revisited with the same data. */
const recent = new Map();
const once = (key, windowMs) => {
  const now = Date.now();
  const last = recent.get(key);
  if (last && now - last < windowMs) return false;
  recent.set(key, now);
  return true;
};
/**
 * Fire a standard Meta event. Safe to call when the pixel is not configured or blocked.
 * `eventID` lets a future server-side (Conversions API) copy of the same event be de-duplicated.
 */
export const track = (event, params, { eventID } = {}) => {
  if (typeof window === 'undefined') return;
  let key = event;
  try {
    key = `${event}:${JSON.stringify(params || {})}:${eventID || ''}`;
  } catch (_) {}
  // PageView has its own per-page guard (trackPageView), so quick redirects still count.
  if (event !== 'PageView' && !once(key, 1000)) return;
  if (!pixelReady || typeof window.fbq !== 'function') {
    if (!pixelReady && Date.now() - startedAt < EARLY_LIMIT_MS && early.length < 20) early.push([event, params, eventID]);
    return;
  }
  try {
    send(event, params, eventID);
  } catch (_) {}
};

const sentLeads = {
  has(id) {
    try {
      return (sessionStorage.getItem('png_leads') || '').split(',').includes(id);
    } catch (_) {
      return false;
    }
  },
  add(id) {
    try {
      const list = (sessionStorage.getItem('png_leads') || '').split(',').filter(Boolean).slice(-20);
      sessionStorage.setItem('png_leads', [...list, id].join(','));
    } catch (_) {}
  },
};

// Pages that are private to one customer (their URL holds a token or their own record), so
// no page view is reported for them. Shop, product and enquiry pages are tracked as usual.
const PRIVATE_PAGES = /^\/(admin|bill|statement|receipt|reset-password|forgot-password|enquiry-sent|enquiries|orders|order-success|profile|notifications|payment-failed)(\/|$)/;
export const isTrackablePage = (pathname) => !PRIVATE_PAGES.test(pathname);

/** One PageView per page visit (initial load and each route change). */
export const trackPageView = (pathname) => {
  if (!isTrackablePage(pathname) || !once(`pv:${pathname}`, 1500)) return;
  track('PageView');
};

let lastContactAt = 0;
/** Contact: WhatsApp / call / email taps. `method` is only the channel, never the number. */
export const trackContact = (method = 'whatsapp') => {
  lastContactAt = Date.now();
  if (!once(`contact:${method}`, 1000)) return;
  track('Contact', { content_category: method });
};
/** True right after a button reported its own Contact (so the page-wide listener skips it). */
export const contactJustTracked = () => Date.now() - lastContactAt < 800;

/**
 * Lead: call only after the enquiry API has answered with success. The enquiry number makes
 * the event ID, so the same enquiry is never counted twice (and a server copy could match it).
 * No name, phone or email is sent.
 */
export const trackLead = (enquiryNumber, source = 'enquiry') => {
  if (!enquiryNumber) return;
  const eventID = `lead-${enquiryNumber}`;
  if (sentLeads.has(eventID)) return;
  sentLeads.add(eventID);
  track('Lead', { content_category: String(source).toLowerCase(), content_name: 'enquiry' }, { eventID });
};

/** Search: the words a visitor searched for. Skipped if it looks like a phone number or email. */
export const trackSearch = (query) => {
  const q = String(query || '').trim().slice(0, 100);
  if (!q || /@|\d{6,}/.test(q.replace(/[\s-]/g, ''))) return;
  if (!once(`search:${q.toLowerCase()}`, 2000)) return;
  track('Search', { search_string: q });
};
