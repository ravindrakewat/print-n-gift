const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** ₹1,299 or ₹1,299.50 */
export const formatINR = (value) => inr.format(Number(value) || 0);

/** Whole-number percentage saved versus MRP, or 0. */
export const discountPercent = (price, mrp) => {
  const p = Number(price);
  const m = Number(mrp);
  if (!m || !p || m <= p) return 0;
  return Math.round(((m - p) / m) * 100);
};

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const formatDate = (value) => (value ? dateFmt.format(new Date(value)) : '—');
export const formatDateTime = (value) => (value ? dateTimeFmt.format(new Date(value)) : '—');

/** Pull a human-readable message out of an axios error. */
export const errorMessage = (err, fallback = 'Something went wrong. Please try again.') => {
  const data = err?.response?.data;
  if (data?.errors?.length) return data.errors.join(' ');
  return data?.message || (err?.message === 'Network Error' ? 'Cannot reach the server. Check your connection.' : fallback);
};
