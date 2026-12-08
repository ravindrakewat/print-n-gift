/**
 * The shop name shown everywhere on the site and in messages.
 *
 * It is "Print-N-Gift" unless VITE_BRAND_NAME is set (e.g. in client/.env.local, or in the
 * Vercel project settings). Remove the variable and the site is Print-N-Gift again — no code
 * or database change needed. When set, it also wins over the store name saved in Settings.
 */
export const DEFAULT_BRAND = 'Print-N-Gift';
const override = String(import.meta.env.VITE_BRAND_NAME || '').trim();

export const BRAND = override || DEFAULT_BRAND;
export const isRebranded = Boolean(override) && override !== DEFAULT_BRAND;

/** The name to show for a stored store / seller name. */
export const brandOf = (stored) => (isRebranded ? BRAND : stored || BRAND);

/** Swap the default name inside any text (translations, saved messages). */
export const rebrand = (text) => (isRebranded && typeof text === 'string' ? text.split(DEFAULT_BRAND).join(BRAND) : text);
