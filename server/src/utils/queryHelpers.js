/**
 * Helpers for turning untrusted query-string values into safe MongoDB filter values.
 */

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Returns an escaped, length-limited string for use with `$regex`, or '' if the input is
 * missing or not a plain string (e.g. `?search[$ne]=x` arrives as an object and is ignored).
 */
const searchTerm = (value, maxLength = 100) => {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().slice(0, maxLength);
  return trimmed ? escapeRegex(trimmed) : '';
};

/** Accept a query value only if it is one of the allowed strings. */
const oneOf = (value, allowed) => (typeof value === 'string' && allowed.includes(value) ? value : undefined);

const parsePagination = (query, { defaultLimit = 20, maxLimit = 50 } = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
};

const paginationMeta = (total, page, limit) => ({ total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });

/** MongoDB filter fragment matching a stock status, mirroring Product's stockStatus virtual. */
const stockStatusFilter = (status) => {
  switch (status) {
    case 'OUT_OF_STOCK':
      return { trackInventory: { $ne: false }, stockQuantity: { $lte: 0 } };
    case 'LOW_STOCK':
      return {
        trackInventory: { $ne: false },
        stockQuantity: { $gt: 0 },
        $expr: { $lte: ['$stockQuantity', { $ifNull: ['$lowStockThreshold', 5] }] },
      };
    case 'IN_STOCK':
      return {
        $or: [
          { trackInventory: false },
          { $expr: { $gt: ['$stockQuantity', { $ifNull: ['$lowStockThreshold', 5] }] } },
        ],
      };
    default:
      return null;
  }
};

/** Same rule as Product's stockStatus virtual, for lean documents. */
const computeStockStatus = (p) => {
  if (p.trackInventory === false) return 'IN_STOCK';
  if ((p.stockQuantity || 0) <= 0) return 'OUT_OF_STOCK';
  if (p.stockQuantity <= (p.lowStockThreshold ?? 5)) return 'LOW_STOCK';
  return 'IN_STOCK';
};

module.exports = {
  escapeRegex,
  searchTerm,
  oneOf,
  parsePagination,
  paginationMeta,
  stockStatusFilter,
  computeStockStatus,
};
