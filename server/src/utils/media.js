/**
 * Inline (base64 data-URI) images are stored in MongoDB by the admin forms. Sending them inside
 * every catalog response makes listings megabytes large and uncacheable. For public responses
 * we swap each data URI for a short, versioned URL served by /api/media with long cache headers.
 *
 * Only public read responses are rewritten. Admin endpoints keep the raw values, so saving an
 * edit form never writes a media URL back into the database.
 */

const isDataUri = (value) => typeof value === 'string' && value.startsWith('data:image/');

// Base for media URLs. PUBLIC_MEDIA_URL lets images be served through the storefront domain
// (e.g. https://printandgift.vercel.app, whose vercel.json proxies /api/media/* to this API
// and caches it on Vercel's CDN). Without it, URLs point at this API as before.
const publicBase = (req) =>
  (process.env.PUBLIC_MEDIA_URL || process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

const version = (doc) => (doc.updatedAt ? new Date(doc.updatedAt).getTime().toString(36) : '0');

const mediaUrl = (base, kind, id, slot, doc) => `${base}/api/media/${kind}/${id}/${slot}?v=${version(doc)}`;

/** Return a copy of a (lean) product with inline images replaced by media URLs. */
const rewriteProductMedia = (product, req) => {
  if (!product || !product._id) return product;
  const base = publicBase(req);
  const id = String(product._id);
  const out = { ...product };

  if (isDataUri(out.thumbnail)) {
    // The admin form saves the first gallery photo as the thumbnail too. Point both at the same
    // URL so the storefront gallery can de-duplicate them (and the browser caches one file).
    const same = Array.isArray(product.images) ? product.images.findIndex((img) => img && img.url === product.thumbnail) : -1;
    out.thumbnail = mediaUrl(base, 'products', id, same >= 0 ? `img-${same}` : 'thumb', product);
  }
  if (Array.isArray(out.images)) {
    out.images = out.images.map((img, i) =>
      img && isDataUri(img.url) ? { ...img, url: mediaUrl(base, 'products', id, `img-${i}`, product) } : img
    );
  }
  if (Array.isArray(out.promoSliderImages)) {
    out.promoSliderImages = out.promoSliderImages.map((url, i) =>
      isDataUri(url) ? mediaUrl(base, 'products', id, `promo-${i}`, product) : url
    );
  }
  if (isDataUri(out.botanicalAnimatedImage)) {
    out.botanicalAnimatedImage = mediaUrl(base, 'products', id, 'botanical', product);
  }
  return out;
};

const rewriteFieldMedia = (doc, req, kind, field) => {
  if (!doc || !doc._id || !isDataUri(doc[field])) return doc;
  return { ...doc, [field]: mediaUrl(publicBase(req), kind, String(doc._id), field, doc) };
};

/** Pick the stored value for a product media slot. */
const productSlotValue = (product, slot) => {
  if (slot === 'thumb') return product.thumbnail;
  if (slot === 'botanical') return product.botanicalAnimatedImage;
  const m = /^(img|promo)-(\d{1,3})$/.exec(slot);
  if (!m) return undefined;
  const index = Number(m[2]);
  return m[1] === 'img' ? product.images?.[index]?.url : product.promoSliderImages?.[index];
};

/** Decode a data URI into { mime, buffer }, or null if it is not a supported image. */
const decodeDataUri = (value) => {
  const m = /^data:(image\/(?:png|jpe?g|webp|gif|avif|svg\+xml));base64,(.+)$/s.exec(value || '');
  if (!m) return null;
  return { mime: m[1], buffer: Buffer.from(m[2], 'base64') };
};

/** Public URLs for a review's photos (only approved reviews are served). */
const withReviewImageUrls = (review, req) => {
  const base = publicBase(req);
  const images = (review.images || []).map((img) => ({ _id: img._id, url: `${base}/api/media/reviews/${review._id}/${img._id}?v=${version(review)}` }));
  return { ...review, images };
};

module.exports = {
  withReviewImageUrls,
  isDataUri,
  rewriteProductMedia,
  rewriteFieldMedia,
  productSlotValue,
  decodeDataUri,
};
