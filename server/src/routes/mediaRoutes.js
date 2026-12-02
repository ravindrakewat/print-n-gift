const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Product, Banner, Category, Review } = require('../models');
const { productSlotValue, decodeDataUri } = require('../utils/media');

const router = express.Router();

/**
 * Small in-memory cache of decoded images, keyed by document, slot and version (?v=). A
 * versioned URL always maps to the same bytes, so a popular product photo is read from the
 * database once instead of on every visitor's first view. Bounded by total size (LRU).
 */
const CACHE_LIMIT_BYTES = (Number(process.env.MEDIA_CACHE_MB) || 48) * 1024 * 1024;
const cache = new Map();
let cachedBytes = 0;

const cacheGet = (key) => {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit); // mark as most recently used
  }
  return hit;
};

const cacheSet = (key, entry) => {
  if (cache.has(key) || entry.buffer.length > CACHE_LIMIT_BYTES / 4) return;
  cache.set(key, entry);
  cachedBytes += entry.buffer.length;
  for (const [k, v] of cache) {
    if (cachedBytes <= CACHE_LIMIT_BYTES) break;
    cache.delete(k);
    cachedBytes -= v.buffer.length;
  }
};

/** Key for versioned URLs only; unversioned ones may change without the URL changing. */
const cacheKey = (req, kind) => (req.query.v ? `${kind}:${req.params.id}:${req.params.slot || ''}:${req.query.v}` : '');

const writeImage = (req, res, { mime, buffer, etag }) => {
  const cache = req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  res.set({
    'Content-Type': mime,
    'Cache-Control': cache,
    // Same lifetime on a CDN in front of the API (Vercel proxies /api/media/* — see client/vercel.json).
    'CDN-Cache-Control': cache,
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  });
  if (req.get('if-none-match') === etag) return res.status(304).end();
  return res.end(buffer);
};

/**
 * Serve an inline image as a binary file. URLs carry ?v=<updatedAt>, so responses can be
 * cached for a long time: when the document changes, the URL changes too.
 * SVG is served with a restrictive CSP so it can't run scripts.
 */
const sendImage = (req, res, value, key = '') => {
  if (typeof value === 'string' && /^https?:\/\//i.test(value) && !value.includes('/api/media/')) {
    return res.redirect(302, value);
  }
  const decoded = decodeDataUri(value);
  if (!decoded) return res.status(404).json({ success: false, message: 'Image not found' });

  const entry = {
    mime: decoded.mime,
    buffer: decoded.buffer,
    etag: `"${crypto.createHash('sha1').update(decoded.buffer).digest('base64url')}"`,
  };
  if (key) cacheSet(key, entry);
  return writeImage(req, res, entry);
};

const validId = (req, res, next) =>
  mongoose.Types.ObjectId.isValid(req.params.id) ? next() : res.status(404).json({ success: false, message: 'Image not found' });

router.get('/products/:id/:slot', validId, async (req, res, next) => {
  try {
    const key = cacheKey(req, 'product');
    const hit = key && cacheGet(key);
    if (hit) return writeImage(req, res, hit);

    const { slot } = req.params;
    // Fetch only the one image requested, not the whole gallery.
    const m = /^(img|promo)-(\d{1,3})$/.exec(slot);
    let value;
    if (slot === 'thumb' || slot === 'botanical') {
      const field = slot === 'thumb' ? 'thumbnail' : 'botanicalAnimatedImage';
      const product = await Product.findOne({ _id: req.params.id, isActive: true }).select(field).lean();
      if (!product) return res.status(404).json({ success: false, message: 'Image not found' });
      value = productSlotValue(product, slot);
    } else if (m) {
      const source = m[1] === 'img' ? '$images.url' : '$promoSliderImages';
      const [doc] = await Product.aggregate([
        { $match: { _id: new mongoose.Types.ObjectId(req.params.id), isActive: true } },
        { $project: { value: { $arrayElemAt: [{ $ifNull: [source, []] }, Number(m[2])] } } },
      ]);
      if (!doc) return res.status(404).json({ success: false, message: 'Image not found' });
      value = doc.value;
    }
    return sendImage(req, res, value, key);
  } catch (err) {
    next(err);
  }
});

router.get('/banners/:id/imageUrl', validId, async (req, res, next) => {
  try {
    const key = cacheKey(req, 'banner');
    const hit = key && cacheGet(key);
    if (hit) return writeImage(req, res, hit);
    const banner = await Banner.findOne({ _id: req.params.id, isActive: true }).select('imageUrl').lean();
    return banner ? sendImage(req, res, banner.imageUrl, key) : res.status(404).json({ success: false, message: 'Image not found' });
  } catch (err) {
    next(err);
  }
});

router.get('/categories/:id/image', validId, async (req, res, next) => {
  try {
    const key = cacheKey(req, 'category');
    const hit = key && cacheGet(key);
    if (hit) return writeImage(req, res, hit);
    const category = await Category.findOne({ _id: req.params.id, isActive: true }).select('image').lean();
    return category ? sendImage(req, res, category.image, key) : res.status(404).json({ success: false, message: 'Image not found' });
  } catch (err) {
    next(err);
  }
});

// Customer photos on reviews. Only approved reviews are public; the admin sees pending photos
// through /api/admin/reviews/:id.
router.get('/reviews/:id/:imageId', validId, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.imageId)) return res.status(404).json({ success: false, message: 'Image not found' });
    const key = cacheKey(req, 'review') && `review:${req.params.id}:${req.params.imageId}:${req.query.v}`;
    const hit = key && cacheGet(key);
    if (hit) return writeImage(req, res, hit);
    const review = await Review.findOne(
      { _id: req.params.id, status: 'Approved' },
      { images: { $elemMatch: { _id: new mongoose.Types.ObjectId(req.params.imageId) } } }
    ).lean();
    const value = review && review.images && review.images[0] && review.images[0].data;
    return value ? sendImage(req, res, value, key) : res.status(404).json({ success: false, message: 'Image not found' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
