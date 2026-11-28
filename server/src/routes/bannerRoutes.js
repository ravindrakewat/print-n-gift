const express = require('express');
const router = express.Router();
const { Banner } = require('../models');
const { sendSuccess } = require('../utils/apiResponse');
const { rewriteFieldMedia } = require('../utils/media');

// GET /api/banners — Public list of active promotional banners
router.get('/', async (req, res, next) => {
  try {
    const banners = await Banner.find({ isActive: true })
      .sort({ position: 1, createdAt: -1 })
      .lean();
    res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=60');
    return sendSuccess(res, 200, 'Banners fetched successfully', banners.map((b) => rewriteFieldMedia(b, req, 'banners', 'imageUrl')));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
