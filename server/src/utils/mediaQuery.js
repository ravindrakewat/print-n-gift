/**
 * Aggregation helpers that keep inline (base64) images inside MongoDB.
 *
 * Product photos uploaded through the admin form are stored as data URIs, often several
 * hundred KB each. Public responses never send them (utils/media.js swaps them for
 * /api/media URLs), so pulling them from the database for every listing is pure waste: with a
 * remote database it made the catalogue take many seconds. These expressions replace each data
 * URI with a short stub ("data:image/~<hash>") on the database server. The stub still starts
 * with "data:image/", so rewriteProductMedia() treats it as inline, and identical images get
 * identical stubs, so de-duplication keeps working.
 */

const stub = (expr) => ({
  $cond: [
    { $eq: [{ $substrCP: [{ $ifNull: [expr, ''] }, 0, 11] }, 'data:image/'] },
    { $concat: ['data:image/~', { $toString: { $toHashedIndexKey: expr } }] },
    { $ifNull: [expr, ''] },
  ],
});

/** Project an images array (optionally only the first `limit` entries) with stubbed URLs. */
const stubImages = (limit) => {
  const input = { $ifNull: ['$images', []] };
  return {
    $map: {
      input: limit ? { $slice: [input, limit] } : input,
      as: 'img',
      in: { url: stub('$$img.url'), alt: '$$img.alt', sortOrder: '$$img.sortOrder', width: '$$img.width', height: '$$img.height' },
    },
  };
};

const stubStrings = (field) => ({ $map: { input: { $ifNull: [field, []] }, as: 's', in: stub('$$s') } });

module.exports = { stub, stubImages, stubStrings };
