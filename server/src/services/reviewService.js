const mongoose = require('mongoose');
const { Review, Order, Product, Enquiry } = require('../models');
const ApiError = require('../utils/ApiError');

const recalculateProductRating = async (productId) => {
  const pId = new mongoose.Types.ObjectId(productId);
  const stats = await Review.aggregate([
    { $match: { product: pId, status: 'Approved' } },
    { $group: { _id: '$product', averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } },
  ]);

  const averageRating = stats.length > 0 ? Math.round(stats[0].averageRating * 10) / 10 : 0;
  const reviewCount = stats.length > 0 ? stats[0].reviewCount : 0;

  await Product.findByIdAndUpdate(productId, { averageRating, reviewCount });
  return { averageRating, reviewCount };
};

/**
 * Who may review: any signed-in customer, once per product. Every review is moderated before it
 * is shown. Print-N-Gift works through enquiries rather than online orders, so the "Verified
 * purchase" badge is given when the customer has a delivered order OR a dispatched/completed
 * enquiry for the product.
 */
const checkReviewEligibility = async (userId, productId) => {
  const existingReview = await Review.findOne({ user: userId, product: productId }).select('_id').lean();
  if (existingReview) {
    return {
      canReview: false,
      eligible: false,
      hasReviewed: true,
      message: 'You have already reviewed this product. Thank you!',
    };
  }

  const [deliveredOrder, doneEnquiry] = await Promise.all([
    Order.findOne({ user: userId, orderStatus: { $in: ['DELIVERED', 'COMPLETED'] }, 'items.product': productId }).select('orderNumber').lean(),
    Enquiry.findOne({ user: userId, status: { $in: ['DISPATCHED', 'COMPLETED'] }, 'items.product': productId }).select('enquiryNumber').lean(),
  ]);

  return {
    canReview: true,
    eligible: true,
    hasReviewed: false,
    message: 'You can review this product.',
    orderNumber: deliveredOrder ? deliveredOrder.orderNumber : doneEnquiry ? doneEnquiry.enquiryNumber : null,
    isVerifiedPurchase: Boolean(deliveredOrder || doneEnquiry),
  };
};

const getProductReviews = async (productId, queryParams = {}) => {
  const page = Math.max(1, parseInt(queryParams.page) || 1);
  const limit = Math.min(30, Math.max(1, parseInt(queryParams.limit) || 10));
  const skip = (page - 1) * limit;

  const filter = {
    product: productId,
    status: 'Approved',
  };

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .select('-images.data')
      .populate('user', 'firstName lastName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
  ]);

  return {
    reviews,
    pagination: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1,
    },
  };
};

const parseRating = (rating) => {
  const n = Number(rating);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new ApiError(400, 'Rating must be a whole number between 1 and 5.');
  return n;
};

const parseText = (value, field, max, { required = false } = {}) => {
  if (value === undefined || value === null) {
    if (required) throw new ApiError(400, `${field} cannot be empty.`);
    return undefined;
  }
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be text.`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new ApiError(400, `${field} cannot be empty.`);
  if (trimmed.length > max) throw new ApiError(400, `${field} must be at most ${max} characters.`);
  return trimmed;
};

const MAX_REVIEW_IMAGES = 4;
const MAX_REVIEW_IMAGE_BYTES = 2 * 1024 * 1024;

/** Validate review photos: data URIs of JPG/PNG/WebP, at most 4, each at most 2 MB. */
const parseImages = (images) => {
  if (images === undefined || images === null) return undefined;
  if (!Array.isArray(images)) throw new ApiError(400, 'Photos must be a list.');
  if (images.length > MAX_REVIEW_IMAGES) throw new ApiError(400, `You can add up to ${MAX_REVIEW_IMAGES} photos.`);
  return images.map((img, i) => {
    const raw = typeof img === 'string' ? img : img && img.data;
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(typeof raw === 'string' ? raw : '');
    if (!m) throw new ApiError(400, `Photo ${i + 1} must be a JPG, PNG or WebP image.`);
    const size = Math.floor((m[2].length * 3) / 4);
    if (size > MAX_REVIEW_IMAGE_BYTES) throw new ApiError(400, `Photo ${i + 1} is larger than 2 MB.`);
    return { mime: m[1], size, data: raw };
  });
};

/** Strip photo data from a review before sending it back (photos are served as files). */
const withoutImageData = (review) => {
  const obj = typeof review.toObject === 'function' ? review.toObject() : { ...review };
  obj.images = (obj.images || []).map(({ _id, mime, size }) => ({ _id, mime, size }));
  return obj;
};

const createReview = async (userId, userName, productId, { rating, comment, title = '', images } = {}) => {
  const parsedRating = parseRating(rating);
  const parsedComment = parseText(comment, 'Review text', 2000, { required: true });
  const parsedTitle = parseText(title, 'Title', 150) || '';
  const parsedImages = parseImages(images) || [];

  const product = await Product.findById(productId);
  if (!product) {
    throw new ApiError(404, 'Product not found.');
  }

  const eligibility = await checkReviewEligibility(userId, productId);
  if (!eligibility.canReview) {
    throw new ApiError(403, eligibility.message);
  }

  const review = await Review.create({
    product: productId,
    user: userId,
    name: userName || 'Verified Buyer',
    title: parsedTitle,
    rating: parsedRating,
    comment: parsedComment,
    images: parsedImages,
    isVerifiedPurchase: Boolean(eligibility.isVerifiedPurchase),
    status: 'Pending',
  });

  return withoutImageData(review);
};

const updateReview = async (userId, reviewId, { rating, comment, title, images } = {}) => {
  const review = await Review.findOne({ _id: reviewId, user: userId });
  if (!review) {
    throw new ApiError(404, 'Review not found or unauthorized.');
  }

  let changed = false;
  if (rating !== undefined) {
    const r = parseRating(rating);
    changed = changed || r !== review.rating;
    review.rating = r;
  }
  if (comment !== undefined) {
    const c = parseText(comment, 'Review text', 2000, { required: true });
    changed = changed || c !== review.comment;
    review.comment = c;
  }
  if (title !== undefined) {
    const t = parseText(title, 'Title', 150) || '';
    changed = changed || t !== review.title;
    review.title = t;
  }

  const parsedImages = parseImages(images);
  if (parsedImages !== undefined) {
    review.images = parsedImages;
    changed = true;
  }

  // Any edit must be moderated again before it is shown publicly.
  if (changed) review.status = 'Pending';

  await review.save();
  await recalculateProductRating(review.product);
  return withoutImageData(review);
};

const deleteReview = async (userId, reviewId) => {
  const review = await Review.findOneAndDelete({ _id: reviewId, user: userId });
  if (!review) {
    throw new ApiError(404, 'Review not found or unauthorized.');
  }
  await recalculateProductRating(review.product);
  return { message: 'Review deleted successfully.' };
};

module.exports = {
  checkReviewEligibility,
  getProductReviews,
  createReview,
  updateReview,
  deleteReview,
  recalculateProductRating,
  withoutImageData,
};
