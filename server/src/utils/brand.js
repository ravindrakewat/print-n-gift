/**
 * The shop name used in bills, receipts, emails and messages.
 *
 * It is "Print-N-Gift" unless BRAND_NAME is set in the environment (server/.env, or Render).
 * Remove the variable and everything is Print-N-Gift again — the name saved in Settings and
 * on old bills is never changed, it is only shown differently while BRAND_NAME is set.
 */
const DEFAULT_BRAND = 'Print-N-Gift';
const override = () => String(process.env.BRAND_NAME || '').trim();

/** The current shop name. */
const BRAND = () => override() || DEFAULT_BRAND;

/** The name to show for a stored store / seller name. */
const brandOf = (stored) => {
  const o = override();
  return o && o !== DEFAULT_BRAND ? o : stored || DEFAULT_BRAND;
};

module.exports = { DEFAULT_BRAND, BRAND, brandOf };
