/**
 * Marketing helpers:
 *  - Attribution: remembers which ad / campaign brought the visitor (UTM tags, fbclid, gclid)
 *    so every enquiry shows where the lead came from.
 *  - Meta Pixel: loaded only when a Pixel ID is set in Admin → Settings, with standard
 *    events (PageView, ViewContent, AddToCart, Lead, Contact) for ad optimisation.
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
let pixelReady = false;
// Events fired before the store settings (with the pixel ID) have loaded — e.g. the landing
// page view of a visitor arriving from an ad. Sent once the pixel starts; dropped after 30 s.
const early = [];
const EARLY_LIMIT_MS = 30000;
const startedAt = Date.now();

export const initMetaPixel = (pixelId) => {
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
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
  }
  window.fbq('init', pixelId);
  early.splice(0).forEach(([event, params]) => {
    try {
      if (params) window.fbq('track', event, params);
      else window.fbq('track', event);
    } catch (_) {}
  });
};

/** Fire a standard Meta event. Safe to call when the pixel is not configured. */
export const track = (event, params) => {
  if (!pixelReady || typeof window.fbq !== 'function') {
    if (!pixelReady && Date.now() - startedAt < EARLY_LIMIT_MS && early.length < 20) early.push([event, params]);
    return;
  }
  try {
    if (params) window.fbq('track', event, params);
    else window.fbq('track', event);
  } catch (_) {}
};

export const trackContact = (method = 'whatsapp') => track('Contact', { content_category: method });
