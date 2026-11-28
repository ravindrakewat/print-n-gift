const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Product, Banner, Category } = require('../models');
const { productSlotValue, decodeDataUri } = require('../utils/media');

const router = express.Router();

/**
 * Serve an inline image as a binary file. URLs carry ?v=<updatedAt>, so responses can be
 * cached for a long time: when the document changes, the URL changes too.
 * SVG is served with a restrictive CSP so it can't run scripts.
 */
const sendImage = (req, res, value) => {
  if (typeof value === 'string' && /^https?:\/\//i.test(value) && !value.includes('/api/media/')) {
    return res.redirect(302, value);
  }
  const decoded = decodeDataUri(value);
  if (!decoded) return res.status(404).json({ success: false, message: 'Image not found' });

  const etag = `"${crypto.createHash('sha1').update(decoded.buffer).digest('base64url')}"`;
  res.set({
    'Content-Type': decoded.mime,
    'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  });
  if (req.get('if-none-match') === etag) return res.status(304).end();
  return res.end(decoded.buffer);
};

const validId = (req, res, next) =>
  mongoose.Types.ObjectId.isValid(req.params.id) ? next() : res.status(404).json({ success: false, message: 'Image not found' });

router.get('/products/:id/:slot', validId, async (req, res, next) => {
  try {
    const { slot } = req.params;
    const projection = slot === 'thumb' ? 'thumbnail' : slot === 'botanical' ? 'botanicalAnimatedImage' : slot.startsWith('promo-') ? 'promoSliderImages' : 'images';
    const product = await Product.findOne({ _id: req.params.id, isActive: true }).select(projection).lean();
    if (!product) return res.status(404).json({ success: false, message: 'Image not found' });
    return sendImage(req, res, productSlotValue(product, slot));
  } catch (err) {
    next(err);
  }
});

router.get('/banners/:id/imageUrl', validId, async (req, res, next) => {
  try {
    const banner = await Banner.findOne({ _id: req.params.id, isActive: true }).select('imageUrl').lean();
    return banner ? sendImage(req, res, banner.imageUrl) : res.status(404).json({ success: false, message: 'Image not found' });
  } catch (err) {
    next(err);
  }
});

router.get('/categories/:id/image', validId, async (req, res, next) => {
  try {
    const category = await Category.findOne({ _id: req.params.id, isActive: true }).select('image').lean();
    return category ? sendImage(req, res, category.image) : res.status(404).json({ success: false, message: 'Image not found' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
