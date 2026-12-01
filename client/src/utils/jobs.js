/**
 * Workshop (printing) and installation helpers shared by the admin Jobs page and the
 * job panel on an order.
 */
import { customerWhatsappLink } from './enquiry';

/** Printing / fabrication stages, in order. [value, label, badge tone] */
export const STAGES = [
  ['NOT_STARTED', 'Not started', ''],
  ['WAITING', 'Waiting to print', 'warning'],
  ['PRINTING', 'Printing', 'info'],
  ['PRINTED', 'Printed', 'info'],
  ['FITTING', 'Framing / fitting', 'gold'],
  ['READY', 'Ready', 'success'],
];
export const STAGE = Object.fromEntries(STAGES.map(([v, l, tone]) => [v, [l, tone]]));

export const INSTALL = {
  NOT_NEEDED: ['No installation', ''],
  TO_SCHEDULE: ['To schedule', 'warning'],
  SCHEDULED: ['Scheduled', 'info'],
  DONE: ['Installed', 'success'],
};

export const TIME_SLOTS = ['Morning (9–12)', 'Afternoon (12–4)', 'Evening (4–8)', 'Night'];

/** Date → 'YYYY-MM-DD' in India time (for <input type="date"> and day comparisons). */
export const ymd = (d) => {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);
};
export const todayYmd = () => ymd(new Date());
export const tomorrowYmd = () => ymd(new Date(Date.now() + 864e5));

/** "10 × 4 ft · 2 boards · 80 sq ft" */
export const sizeText = (s, t = (x, v) => x.replace(/\{(\w+)\}/g, (m, k) => v?.[k] ?? m)) => {
  if (!s) return '';
  const parts = [];
  if (s.width && s.height) parts.push(`${s.width} × ${s.height} ft`);
  if (s.quantity > 1) parts.push(t('{n} boards', { n: s.quantity }));
  if (s.sqft) parts.push(`${s.sqft} sq ft`);
  return parts.join(' · ');
};

export const hasSignage = (e) => Boolean(e?.signage && (e.signage.sqft || e.signage.material || e.signage.siteAddress || e.signage.needsInstallation));

/** What the job is, in one line: size + material, or the items. */
export const jobSummary = (e, t) => {
  if (hasSignage(e)) return [e.signage.material, sizeText(e.signage, t)].filter(Boolean).join(' — ');
  const items = (e.items || []).map((i) => `${i.name} × ${i.quantity}`).join(', ');
  return items || (e.message || '').slice(0, 120);
};

/** Job card sent to the team leader on WhatsApp. */
export const jobCardText = (e, t) => {
  const lines = [
    `*${t('Installation job')} — ${e.enquiryNumber}*`,
    e.work?.installDate ? `📅 ${new Date(e.work.installDate).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}${e.work.installTime ? `, ${t(e.work.installTime)}` : ''}` : '',
    `👤 ${e.name} — +91 ${e.phone}`,
    e.signage?.siteAddress ? `📍 ${e.signage.siteAddress}` : '',
    e.signage?.mapLink ? `🗺️ ${e.signage.mapLink}` : '',
    hasSignage(e) ? `🪧 ${jobSummary(e, t)}` : '',
    !hasSignage(e) && (e.items || []).length ? `🪧 ${jobSummary(e, t)}` : '',
    e.work?.installNote ? `📝 ${e.work.installNote}` : '',
    e.balanceDue > 0 || (e.quotedAmount != null && e.quotedAmount - (e.amountPaid || 0) > 0)
      ? `💰 ${t('Collect balance')}: ₹${(e.balanceDue ?? e.quotedAmount - (e.amountPaid || 0)).toLocaleString('en-IN')}`
      : '',
    '',
    t('Please send photos after installation.'),
  ];
  return lines.filter((l, i) => l || i === lines.length - 2).join('\n');
};

export const teamWhatsappLink = (phone, text) => customerWhatsappLink(phone, text);
