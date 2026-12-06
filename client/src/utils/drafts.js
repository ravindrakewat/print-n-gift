/**
 * Unsaved form drafts kept in this browser (localStorage), so a bill or payment being typed
 * survives a power cut, a closed tab, a phone restart or an accidental "back".
 * Drafts never reach the server and never use a bill number.
 */

const PREFIX = 'png_draft:';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000; // forget drafts after 30 days

export const readDraft = (key, maxAge = MAX_AGE) => {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object' || !d.savedAt || Date.now() - d.savedAt > maxAge) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return d;
  } catch (_) {
    return null;
  }
};

export const writeDraft = (key, data) => {
  try {
    const savedAt = Date.now();
    localStorage.setItem(PREFIX + key, JSON.stringify({ ...data, savedAt }));
    return savedAt;
  } catch (_) {
    return null; // storage full or blocked: the form still works, just without a draft
  }
};

export const clearDraft = (key) => {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch (_) {
    /* ignore */
  }
};

/** "5 min ago" style label for when a draft was saved. */
export const savedAgo = (ts, t) => {
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return t('just now');
  if (mins < 60) return t('{count} min ago', { count: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return t('{count} hours ago', { count: hours });
  return new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};
