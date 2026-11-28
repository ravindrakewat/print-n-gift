/**
 * Recompute every product's averageRating and reviewCount from approved reviews.
 * Fixes ratings that were invented by old seed data.
 *
 * Usage: npm run recalc:ratings          (dry run: shows what would change)
 *        npm run recalc:ratings -- --apply
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { Product } = require('../models');
const { recalculateProductRating } = require('../services/reviewService');

(async () => {
  const apply = process.argv.includes('--apply');
  if (!process.env.MONGO_URI) throw new Error('Set MONGO_URI.');
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'print_n_gift_db' });

  const { Review } = require('../models');
  const products = await Product.find().select('name averageRating reviewCount').lean();
  let changed = 0;
  for (const p of products) {
    const stats = await Review.aggregate([
      { $match: { product: p._id, status: 'Approved' } },
      { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } },
    ]);
    const avg = stats.length ? Math.round(stats[0].avg * 10) / 10 : 0;
    const n = stats.length ? stats[0].n : 0;
    if (avg !== p.averageRating || n !== p.reviewCount) {
      changed += 1;
      console.log(`${p.name}: ${p.averageRating} (${p.reviewCount}) → ${avg} (${n})`);
      if (apply) await recalculateProductRating(p._id);
    }
  }
  console.log(`${changed} of ${products.length} products ${apply ? 'updated' : 'would change (dry run; add --apply)'}.`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
