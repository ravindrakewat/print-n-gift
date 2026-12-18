const shipmentService = require('../services/shipmentService');
const invoiceService = require('../services/invoiceService');
const { recalculateProductRating } = require('../services/reviewService');
const { adminUpdateOrder } = require('../services/adminOrderService');
const mongoose = require('mongoose');
const {
  User,
  Product,
  Order,
  Payment,
  Coupon,
  Review,
  Banner,
  StoreSettings,
  Shipment,
  Invoice,
  Session,
} = require('../models');
const ApiError = require('../utils/ApiError');
const { sendSuccess } = require('../utils/apiResponse');
const { rewriteProductMedia } = require('../utils/media');
const { stub, stubImages } = require('../utils/mediaQuery');
const {
  searchTerm,
  oneOf,
  parsePagination,
  paginationMeta,
  stockStatusFilter,
  computeStockStatus,
} = require('../utils/queryHelpers');

const ORDER_STATUSES = [
  'PAYMENT_PENDING',
  'PLACED',
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'OUT_OF_STOCK_PENDING_REFUND',
];
const PAYMENT_STATUSES = ['PENDING', 'PAID', 'FAILED', 'REFUNDED', 'REFUND_PENDING'];

/** Orders that count as real sales: placed, not cancelled, not awaiting payment, not refunded. */
const REVENUE_MATCH = {
  orderStatus: { $nin: ['CANCELLED', 'PAYMENT_PENDING', 'OUT_OF_STOCK_PENDING_REFUND'] },
  paymentStatus: { $nin: ['REFUNDED', 'REFUND_PENDING', 'FAILED'] },
};

const LOW_STOCK_FILTER = stockStatusFilter('LOW_STOCK');
const OUT_OF_STOCK_FILTER = stockStatusFilter('OUT_OF_STOCK');
const ATTENTION_STOCK_FILTER = {
  trackInventory: { $ne: false },
  $expr: { $lte: ['$stockQuantity', { $ifNull: ['$lowStockThreshold', 5] }] },
};

const withStockStatus = (p) => ({ ...p, stockStatus: computeStockStatus(p) });

const toObjectIdOrNull = (value) =>
  typeof value === 'string' && mongoose.Types.ObjectId.isValid(value) ? new mongoose.Types.ObjectId(value) : null;

// 1. Dashboard Overview Metrics
const getDashboardMetrics = async (req, res, next) => {
  try {
    const [
      totalOrders,
      pendingOrders,
      awaitingPayment,
      refundsPending,
      totalCustomers,
      totalProducts,
      lowStockCount,
      revenueResult,
      recentOrders,
      lowStockProducts,
    ] = await Promise.all([
      Order.countDocuments(REVENUE_MATCH),
      Order.countDocuments({ orderStatus: { $in: ['PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED'] } }),
      Order.countDocuments({ orderStatus: 'PAYMENT_PENDING' }),
      Order.countDocuments({ paymentStatus: 'REFUND_PENDING' }),
      User.countDocuments({ role: { $ne: 'admin' } }),
      Product.countDocuments({ isActive: true }),
      Product.countDocuments(ATTENTION_STOCK_FILTER),
      Order.aggregate([{ $match: REVENUE_MATCH }, { $group: { _id: null, total: { $sum: '$grandTotal' } } }]),
      Order.find()
        .select('orderNumber user grandTotal orderStatus paymentStatus paymentMethod createdAt shippingAddress.fullName')
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('user', 'firstName lastName email')
        .lean(),
      Product.find(ATTENTION_STOCK_FILTER)
        .select('name sku stockQuantity lowStockThreshold trackInventory sellingPrice')
        .sort({ stockQuantity: 1 })
        .limit(5)
        .lean(),
    ]);
    const enquiryService = require('../services/enquiryService');
    const [enquiryCounts, latestEnquiries, collections, waiting] = await Promise.all([
      enquiryService.countOpenEnquiries(),
      enquiryService.recentEnquiries(6),
      require('../services/enquiryPaymentService').paymentSummary(),
      enquiryService.waitingEnquiries(8),
    ]);

    return sendSuccess(res, 200, 'Dashboard metrics fetched successfully', {
      ...enquiryCounts,
      collections,
      waitingEnquiries: waiting,
      recentEnquiries: latestEnquiries.map((e) => ({ ...e, statusLabel: enquiryService.STATUS_LABELS[e.status] })),
      totalOrders,
      pendingOrders,
      awaitingPayment,
      refundsPending,
      totalCustomers,
      totalProducts,
      lowStockProducts: lowStockCount,
      totalRevenue: revenueResult.length > 0 ? revenueResult[0].total : 0,
      recentOrders,
      lowStockAlerts: lowStockProducts.map(withStockStatus),
    });
  } catch (error) {
    next(error);
  }
};

// 2. Dashboard Revenue Trend Aggregation
const getRevenueTrend = async (req, res, next) => {
  try {
    const daysByPeriod = { '7d': 7, '30d': 30, '90d': 90, '1y': 365 };
    const days = daysByPeriod[req.query.period] || 30;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const trend = await Order.aggregate([
      { $match: { ...REVENUE_MATCH, createdAt: { $gte: startDate } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          revenue: { $sum: '$grandTotal' },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    return sendSuccess(res, 200, 'Revenue trend aggregated successfully', trend);
  } catch (error) {
    next(error);
  }
};

// 3. Admin Product Listing
const getAdminProducts = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const conditions = [];
    const search = searchTerm(req.query.search);
    if (search) {
      conditions.push({
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { sku: { $regex: search, $options: 'i' } },
          { slug: { $regex: search, $options: 'i' } },
        ],
      });
    }
    const categoryId = toObjectIdOrNull(req.query.category);
    if (categoryId) conditions.push({ category: categoryId });
    if (req.query.status === 'active') conditions.push({ isActive: true });
    if (req.query.status === 'inactive') conditions.push({ isActive: false });
    const stock = stockStatusFilter(req.query.stockStatus);
    if (stock) conditions.push(stock);
    const filter = conditions.length ? { $and: conditions } : {};

    const sortMap = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      name: { name: 1 },
      priceLow: { sellingPrice: 1 },
      priceHigh: { sellingPrice: -1 },
      stockLow: { stockQuantity: 1 },
    };
    const sort = sortMap[req.query.sort] || sortMap.newest;

    // The table shows one small photo per product. Inline (base64) photos stay in the database:
    // active products get a cached /api/media URL (as on the storefront). The media route only
    // serves active products, so hidden products send their single main photo inline instead
    // (previously every row sent its first photo twice: thumbnail + images[0]).
    const realThumb = {
      $cond: [
        { $gt: [{ $strLenCP: { $ifNull: ['$thumbnail', ''] } }, 0] },
        '$thumbnail',
        { $ifNull: [{ $arrayElemAt: ['$images.url', 0] }, ''] },
      ],
    };
    const [products, total] = await Promise.all([
      // Shrink photos before sorting (see productService: full documents pass the 32 MB sort limit).
      Product.aggregate([
        { $match: filter },
        {
          $project: {
            name: 1, slug: 1, sku: 1, category: 1, mrp: 1, sellingPrice: 1, priceUnit: 1, stockQuantity: 1, lowStockThreshold: 1,
            trackInventory: 1, isActive: 1, isFeatured: 1, averageRating: 1, reviewCount: 1, createdAt: 1, updatedAt: 1,
            thumbnail: { $cond: [{ $eq: ['$isActive', true] }, stub('$thumbnail'), realThumb] },
            images: { $cond: [{ $eq: ['$isActive', true] }, stubImages(1), []] },
          },
        },
        { $sort: { ...sort, _id: 1 } },
        { $skip: skip },
        { $limit: limit },
        { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'category', pipeline: [{ $project: { name: 1, slug: 1 } }] } },
        { $set: { category: { $ifNull: [{ $first: '$category' }, null] } } },
      ]),
      Product.countDocuments(filter),
    ]);

    const rows = products.map((p) => withStockStatus(p.isActive === true ? rewriteProductMedia(p, req) : p));
    return sendSuccess(res, 200, 'Admin products fetched successfully', rows, paginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
};

// Full product document for the admin edit form (includes cost price and all media).
const getAdminProductDetail = async (req, res, next) => {
  try {
    if (!toObjectIdOrNull(req.params.id)) throw new ApiError(400, 'Invalid product id.');
    const product = await Product.findById(req.params.id)
      .select('+costPrice')
      .populate('category', 'name slug')
      .populate('subCategory', 'name slug')
      .lean();
    if (!product) throw new ApiError(404, 'Product not found');
    return sendSuccess(res, 200, 'Product fetched successfully', withStockStatus(product));
  } catch (error) {
    next(error);
  }
};

// 4. Admin Inventory Management List
const getAdminInventory = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const conditions = [];
    const search = searchTerm(req.query.search);
    if (search) {
      conditions.push({ $or: [{ name: { $regex: search, $options: 'i' } }, { sku: { $regex: search, $options: 'i' } }] });
    }
    const stock = stockStatusFilter(req.query.status);
    if (stock) conditions.push(stock);
    const filter = conditions.length ? { $and: conditions } : {};

    const [inventory, total] = await Promise.all([
      // Same fields as before; picked before the sort so the photo galleries are not sorted along.
      Product.aggregate([
        { $match: filter },
        { $project: { name: 1, sku: 1, thumbnail: 1, stockQuantity: 1, lowStockThreshold: 1, trackInventory: 1, sellingPrice: 1, isActive: 1 } },
        { $sort: { stockQuantity: 1, name: 1, _id: 1 } },
        { $skip: skip },
        { $limit: limit },
      ]),
      Product.countDocuments(filter),
    ]);

    return sendSuccess(res, 200, 'Inventory list fetched successfully', inventory.map(withStockStatus), paginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
};

// Update Inventory Stock Quantity
const updateAdminInventory = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid product id.');
    const { stockQuantity, lowStockThreshold } = req.body;

    const parsedStock = Number(stockQuantity);
    if (!Number.isInteger(parsedStock) || parsedStock < 0 || parsedStock > 1000000) {
      throw new ApiError(400, 'Stock quantity must be a non-negative whole number.');
    }

    const update = { stockQuantity: parsedStock };
    if (lowStockThreshold !== undefined) {
      const parsedThreshold = Number(lowStockThreshold);
      if (!Number.isInteger(parsedThreshold) || parsedThreshold < 0) {
        throw new ApiError(400, 'Low-stock threshold must be a non-negative whole number.');
      }
      update.lowStockThreshold = parsedThreshold;
    }

    const product = await Product.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true })
      .select('name sku stockQuantity lowStockThreshold trackInventory sellingPrice isActive')
      .lean();
    if (!product) throw new ApiError(404, 'Product not found');

    return sendSuccess(res, 200, 'Inventory stock updated successfully', withStockStatus(product));
  } catch (error) {
    next(error);
  }
};

// 5. Admin Orders Listing
const getAdminOrders = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = {};
    const search = searchTerm(req.query.search);
    if (search) {
      filter.$or = [
        { orderNumber: { $regex: search, $options: 'i' } },
        { 'shippingAddress.fullName': { $regex: search, $options: 'i' } },
        { 'shippingAddress.phone': { $regex: search, $options: 'i' } },
      ];
    }
    const orderStatus = oneOf(req.query.orderStatus, ORDER_STATUSES);
    if (orderStatus) filter.orderStatus = orderStatus;
    const paymentStatus = oneOf(req.query.paymentStatus, PAYMENT_STATUSES);
    if (paymentStatus) filter.paymentStatus = paymentStatus;
    const paymentMethod = oneOf(req.query.paymentMethod, ['ONLINE', 'COD']);
    if (paymentMethod) filter.paymentMethod = paymentMethod;

    const sortMap = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      totalHigh: { grandTotal: -1 },
      totalLow: { grandTotal: 1 },
    };

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .select('-idempotencyKey -billingAddress -items.hsnCode -items.gstRate -items.taxInclusive')
        .populate('user', 'firstName lastName email phone')
        .sort(sortMap[req.query.sort] || sortMap.newest)
        .skip(skip)
        .limit(limit)
        .lean(),
      Order.countDocuments(filter),
    ]);

    return sendSuccess(res, 200, 'Admin orders fetched successfully', orders, paginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
};

// Get Admin Order Detail
const getAdminOrderDetail = async (req, res, next) => {
  try {
    const { orderNumber } = req.params;
    const order = await Order.findOne({ orderNumber: String(orderNumber).toUpperCase() })
      .select('-idempotencyKey')
      .populate('user', 'firstName lastName email phone')
      .lean();
    if (!order) {
      throw new ApiError(404, 'Order not found');
    }

    const [payment, shipment, invoice] = await Promise.all([
      Payment.findOne({ order: order._id }).sort({ createdAt: -1 }).select('-providerSignature').lean(),
      Shipment.findOne({ order: order._id }).lean(),
      Invoice.findOne({ order: order._id }).lean(),
    ]);

    return sendSuccess(res, 200, 'Order details fetched successfully', { order, payment, shipment, invoice });
  } catch (error) {
    next(error);
  }
};

// Update Admin Order Status: all business rules live in adminOrderService
const updateAdminOrderStatus = async (req, res, next) => {
  try {
    const { orderStatus, paymentStatus, reason } = req.body;
    const order = await adminUpdateOrder(req.params.orderNumber, { orderStatus, paymentStatus, reason });
    return sendSuccess(res, 200, 'Order status updated successfully', order);
  } catch (error) {
    next(error);
  }
};

// 6. Admin Customer Management
const getAdminCustomers = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { role: { $ne: 'admin' } };
    const search = searchTerm(req.query.search);
    if (search) {
      filter.$or = [
        { firstName: { $regex: search, $options: 'i' } },
        { lastName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
    }
    if (req.query.status === 'active') filter.isActive = true;
    if (req.query.status === 'inactive') filter.isActive = false;

    const [users, total] = await Promise.all([
      User.find(filter)
        .select('firstName lastName name email phone role isActive isVerified createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    // Order count and lifetime value per customer on this page, in one aggregation.
    const stats = await Order.aggregate([
      { $match: { user: { $in: users.map((u) => u._id) }, ...REVENUE_MATCH } },
      { $group: { _id: '$user', orderCount: { $sum: 1 }, totalSpent: { $sum: '$grandTotal' } } },
    ]);
    const statsByUser = new Map(stats.map((s) => [String(s._id), s]));
    const data = users.map((u) => ({
      ...u,
      orderCount: statsByUser.get(String(u._id))?.orderCount || 0,
      totalSpent: statsByUser.get(String(u._id))?.totalSpent || 0,
    }));

    return sendSuccess(res, 200, 'Customers fetched successfully', data, paginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
};

// Customer Detail & Orders
const getAdminCustomerDetail = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid customer id.');
    const user = await User.findById(id).select('-password -passwordResetTokenHash -passwordResetExpiresAt').lean();
    if (!user) {
      throw new ApiError(404, 'Customer not found');
    }

    const orders = await Order.find({ user: id })
      .select('orderNumber grandTotal orderStatus paymentStatus paymentMethod createdAt items.name items.quantity')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return sendSuccess(res, 200, 'Customer details fetched successfully', { customer: user, orders });
  } catch (error) {
    next(error);
  }
};

// Toggle Customer Account Status
const toggleCustomerStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid customer id.');
    if (String(id) === String(req.user._id)) {
      throw new ApiError(400, 'You cannot change the status of your own account.');
    }
    if (req.body.isActive !== undefined && typeof req.body.isActive !== 'boolean') {
      throw new ApiError(400, 'isActive must be true or false.');
    }

    const user = await User.findById(id);
    if (!user) throw new ApiError(404, 'Customer not found');
    if (user.role === 'admin') throw new ApiError(403, 'Admin accounts cannot be deactivated here.');

    user.isActive = req.body.isActive !== undefined ? req.body.isActive : !user.isActive;
    await user.save();

    // A deactivated account is signed out everywhere immediately.
    if (!user.isActive) {
      await Session.updateMany({ user: user._id, isRevoked: false }, { $set: { isRevoked: true } });
    }

    return sendSuccess(res, 200, 'Customer status updated successfully', { _id: user._id, isActive: user.isActive });
  } catch (error) {
    next(error);
  }
};

// 7. Coupon Management APIs
const COUPON_FIELDS = [
  'code',
  'discountType',
  'discountAmount',
  'minPurchaseAmount',
  'maxDiscountAmount',
  'expiryDate',
  'usageLimit',
  'userUsageLimit',
  'isActive',
];

/** Validate and normalise coupon input. `partial` allows updates that omit required fields. */
const parseCouponInput = (body, { partial = false } = {}) => {
  const data = {};
  const errors = [];
  for (const key of COUPON_FIELDS) {
    if (body[key] !== undefined) data[key] = body[key];
  }

  if (data.code !== undefined) {
    if (typeof data.code !== 'string' || !/^[A-Za-z0-9_-]{3,30}$/.test(data.code.trim())) {
      errors.push('Code must be 3–30 letters, numbers, dashes or underscores.');
    } else data.code = data.code.trim().toUpperCase();
  } else if (!partial) errors.push('Code is required.');

  if (data.discountType !== undefined && !['percentage', 'fixed'].includes(data.discountType)) {
    errors.push('Discount type must be percentage or fixed.');
  }

  const numeric = ['discountAmount', 'minPurchaseAmount', 'maxDiscountAmount', 'usageLimit', 'userUsageLimit'];
  for (const key of numeric) {
    if (data[key] === undefined || data[key] === '') {
      if (data[key] === '') delete data[key];
      continue;
    }
    const n = Number(data[key]);
    if (!Number.isFinite(n) || n < 0) errors.push(`${key} must be a non-negative number.`);
    else data[key] = n;
  }
  if (data.discountAmount === undefined && !partial) errors.push('Discount amount is required.');
  if (data.discountAmount !== undefined && data.discountAmount <= 0) errors.push('Discount amount must be greater than 0.');
  const type = data.discountType || (partial ? undefined : 'percentage');
  if (type === 'percentage' && data.discountAmount > 100) errors.push('A percentage discount cannot exceed 100.');
  for (const key of ['usageLimit', 'userUsageLimit']) {
    if (data[key] !== undefined && !Number.isInteger(data[key])) errors.push(`${key} must be a whole number.`);
  }

  if (data.expiryDate !== undefined) {
    const d = new Date(data.expiryDate);
    if (Number.isNaN(d.getTime())) errors.push('Expiry date is invalid.');
    else data.expiryDate = d;
  } else if (!partial) errors.push('Expiry date is required.');

  if (data.isActive !== undefined && typeof data.isActive !== 'boolean') errors.push('isActive must be true or false.');

  if (errors.length) throw new ApiError(400, 'Coupon validation failed', errors);
  return data;
};

const getAdminCoupons = async (req, res, next) => {
  try {
    const coupons = await Coupon.find().select('-usedBy').sort({ createdAt: -1 }).lean();
    return sendSuccess(res, 200, 'Coupons fetched successfully', coupons);
  } catch (error) {
    next(error);
  }
};

const createAdminCoupon = async (req, res, next) => {
  try {
    const data = parseCouponInput(req.body);
    const coupon = await Coupon.create({
      discountType: 'percentage',
      minPurchaseAmount: 0,
      maxDiscountAmount: 0,
      usageLimit: 100,
      userUsageLimit: 0,
      ...data,
    });
    return sendSuccess(res, 201, 'Coupon created successfully', coupon);
  } catch (error) {
    next(error);
  }
};

const updateAdminCoupon = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid coupon id.');
    const data = parseCouponInput(req.body, { partial: true });
    const coupon = await Coupon.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true }).select('-usedBy');
    if (!coupon) throw new ApiError(404, 'Coupon not found');
    return sendSuccess(res, 200, 'Coupon updated successfully', coupon);
  } catch (error) {
    next(error);
  }
};

const deleteAdminCoupon = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid coupon id.');
    const deleted = await Coupon.findByIdAndDelete(id);
    if (!deleted) throw new ApiError(404, 'Coupon not found');
    return sendSuccess(res, 200, 'Coupon deleted successfully');
  } catch (error) {
    next(error);
  }
};

// 8. Review Moderation APIs
const getAdminReviews = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
    const filter = {};
    const status = oneOf(req.query.status, ['Pending', 'Approved', 'Rejected']);
    if (status) filter.status = status;
    const search = searchTerm(req.query.search);
    if (search) filter.$or = [{ comment: { $regex: search, $options: 'i' } }, { title: { $regex: search, $options: 'i' } }, { name: { $regex: search, $options: 'i' } }];

    const [reviews, total] = await Promise.all([
      Review.find(filter)
        .select('-images.data')
        .populate('product', 'name slug thumbnail')
        .populate('user', 'firstName lastName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Review.countDocuments(filter),
    ]);
    return sendSuccess(res, 200, 'Reviews fetched successfully', reviews, paginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
};

/** One review with its photos (for moderation; photos of pending reviews are not public). */
const getAdminReview = async (req, res, next) => {
  try {
    if (!toObjectIdOrNull(req.params.id)) throw new ApiError(400, 'Invalid review id.');
    const review = await Review.findById(req.params.id).populate('product', 'name slug').populate('user', 'firstName lastName email').lean();
    if (!review) throw new ApiError(404, 'Review not found');
    return sendSuccess(res, 200, 'Review fetched', review);
  } catch (error) {
    next(error);
  }
};

const updateReviewStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid review id.');
    const { status } = req.body;
    if (!['Pending', 'Approved', 'Rejected'].includes(status)) {
      throw new ApiError(400, 'Status must be Pending, Approved, or Rejected');
    }

    const review = await Review.findByIdAndUpdate(id, { $set: { status } }, { new: true });
    if (!review) throw new ApiError(404, 'Review not found');
    if (review.product) await recalculateProductRating(review.product);

    return sendSuccess(res, 200, 'Review status updated successfully', review);
  } catch (error) {
    next(error);
  }
};

const deleteAdminReview = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid review id.');
    const review = await Review.findByIdAndDelete(id);
    if (!review) throw new ApiError(404, 'Review not found');
    if (review.product) await recalculateProductRating(review.product);
    return sendSuccess(res, 200, 'Review deleted successfully');
  } catch (error) {
    next(error);
  }
};

// 9. Banner Management APIs
const isSafeImageUrl = (url) =>
  typeof url === 'string' && (/^https?:\/\//i.test(url) || /^data:image\/(png|jpe?g|webp|gif|avif);base64,/i.test(url) || url.startsWith('/'));
const isSafeLinkUrl = (url) => typeof url === 'string' && (/^https?:\/\//i.test(url) || (url.startsWith('/') && !url.startsWith('//')));

const parseBannerInput = (body, { partial = false } = {}) => {
  const data = {};
  const errors = [];
  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim()) errors.push('Title is required.');
    else data.title = body.title.trim().slice(0, 150);
  } else if (!partial) errors.push('Title is required.');
  if (body.subtitle !== undefined) data.subtitle = typeof body.subtitle === 'string' ? body.subtitle.slice(0, 300) : '';
  if (body.imageUrl !== undefined) {
    if (!isSafeImageUrl(body.imageUrl)) errors.push('Image must be an http(s) URL, a site path, or an uploaded image.');
    else data.imageUrl = body.imageUrl;
  } else if (!partial) errors.push('Image is required.');
  if (body.linkUrl !== undefined) {
    if (body.linkUrl === '') data.linkUrl = '/shop';
    else if (!isSafeLinkUrl(body.linkUrl)) errors.push('Link must be a site path (e.g. /shop) or an http(s) URL.');
    else data.linkUrl = body.linkUrl;
  }
  if (body.position !== undefined) {
    const n = Number(body.position);
    if (!Number.isInteger(n)) errors.push('Position must be a whole number.');
    else data.position = n;
  }
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') errors.push('isActive must be true or false.');
    else data.isActive = body.isActive;
  }
  if (errors.length) throw new ApiError(400, 'Banner validation failed', errors);
  return data;
};

const getAdminBanners = async (req, res, next) => {
  try {
    const banners = await Banner.find().sort({ position: 1, createdAt: -1 }).lean();
    return sendSuccess(res, 200, 'Banners fetched successfully', banners);
  } catch (error) {
    next(error);
  }
};

const createAdminBanner = async (req, res, next) => {
  try {
    const data = parseBannerInput(req.body);
    const banner = await Banner.create({ linkUrl: '/shop', position: 0, isActive: true, subtitle: '', ...data });
    return sendSuccess(res, 201, 'Banner created successfully', banner);
  } catch (error) {
    next(error);
  }
};

const updateAdminBanner = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid banner id.');
    const data = parseBannerInput(req.body, { partial: true });
    const banner = await Banner.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true });
    if (!banner) throw new ApiError(404, 'Banner not found');
    return sendSuccess(res, 200, 'Banner updated successfully', banner);
  } catch (error) {
    next(error);
  }
};

const deleteAdminBanner = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!toObjectIdOrNull(id)) throw new ApiError(400, 'Invalid banner id.');
    const deleted = await Banner.findByIdAndDelete(id);
    if (!deleted) throw new ApiError(404, 'Banner not found');
    return sendSuccess(res, 200, 'Banner deleted successfully');
  } catch (error) {
    next(error);
  }
};

// 10. Reports Aggregation APIs
const parseDateParam = (value, endOfDay = false) => {
  if (typeof value !== 'string' || !value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, `Invalid date: ${value}`);
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) d.setUTCHours(23, 59, 59, 999);
  return d;
};

const getSalesReport = async (req, res, next) => {
  try {
    const from = parseDateParam(req.query.from);
    const to = parseDateParam(req.query.to, true);
    const filter = { ...REVENUE_MATCH };
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = from;
      if (to) filter.createdAt.$lte = to;
    }

    const [summary, byPaymentMethod, topProducts] = await Promise.all([
      Order.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            grossSales: { $sum: '$subtotal' },
            discount: { $sum: '$discount' },
            shipping: { $sum: '$shippingCharge' },
            tax: { $sum: '$tax' },
            netSales: { $sum: '$grandTotal' },
          },
        },
      ]),
      Order.aggregate([
        { $match: filter },
        { $group: { _id: '$paymentMethod', orders: { $sum: 1 }, revenue: { $sum: '$grandTotal' } } },
      ]),
      Order.aggregate([
        { $match: filter },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.product',
            name: { $first: '$items.name' },
            quantity: { $sum: '$items.quantity' },
            revenue: { $sum: '$items.subtotal' },
          },
        },
        { $sort: { revenue: -1 } },
        { $limit: 10 },
      ]),
    ]);

    const result = summary[0] || { totalOrders: 0, grossSales: 0, discount: 0, shipping: 0, tax: 0, netSales: 0 };
    delete result._id;
    result.averageOrderValue = result.totalOrders ? Math.round((result.netSales / result.totalOrders) * 100) / 100 : 0;
    result.byPaymentMethod = byPaymentMethod;
    result.topProducts = topProducts;

    return sendSuccess(res, 200, 'Sales report generated successfully', result);
  } catch (error) {
    next(error);
  }
};

const getInventoryReport = async (req, res, next) => {
  try {
    const [totalProducts, inStock, lowStock, outOfStock, topLowStock] = await Promise.all([
      Product.countDocuments(),
      Product.countDocuments(stockStatusFilter('IN_STOCK')),
      Product.countDocuments(LOW_STOCK_FILTER),
      Product.countDocuments(OUT_OF_STOCK_FILTER),
      Product.find(ATTENTION_STOCK_FILTER)
        .select('name sku stockQuantity lowStockThreshold trackInventory sellingPrice')
        .sort({ stockQuantity: 1 })
        .limit(10)
        .lean(),
    ]);

    return sendSuccess(res, 200, 'Inventory report generated successfully', {
      totalProducts,
      inStock,
      lowStock,
      outOfStock,
      topLowStock: topLowStock.map(withStockStatus),
    });
  } catch (error) {
    next(error);
  }
};

// Payments overview (read-only)
const getAdminPayments = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = {};
    const status = oneOf(req.query.status, PAYMENT_STATUSES);
    if (status) filter.status = status;
    const provider = oneOf(req.query.provider, ['RAZORPAY', 'COD']);
    if (provider) filter.provider = provider;
    if (req.query.refund === 'pending') filter.refundStatus = 'PENDING';
    const search = searchTerm(req.query.search);
    if (search) {
      filter.$or = [
        { providerOrderId: { $regex: search, $options: 'i' } },
        { providerPaymentId: { $regex: search, $options: 'i' } },
      ];
    }

    const [payments, total] = await Promise.all([
      Payment.find(filter)
        .select('-providerSignature')
        .populate('order', 'orderNumber orderStatus grandTotal')
        .populate('user', 'firstName lastName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Payment.countDocuments(filter),
    ]);
    return sendSuccess(res, 200, 'Payments fetched successfully', payments, paginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
};

// 11. Admin Store Settings API
const getAdminSettings = async (req, res, next) => {
  try {
    let settings = await StoreSettings.findOne().lean();
    if (!settings) {
      settings = await StoreSettings.create({});
    }
    return sendSuccess(res, 200, 'Store settings fetched successfully', settings);
  } catch (error) {
    next(error);
  }
};

const updateAdminSettings = async (req, res, next) => {
  try {
    let settings = await StoreSettings.findOne();
    if (!settings) settings = new StoreSettings({});
    {
      // Whitelist update fields to protect internal settings (also on first create)
      const allowed = [
        'storeName',
        'supportEmail',
        'supportPhone',
        'whatsappNumber',
        'enquiryResponseHours',
        'enquiryAlertEmail',
        'currency',
        'freeShippingThreshold',
        'defaultShippingCharge',
        'codAvailable',
        'prepaidAvailable',
        'minOrderValue',
        'maxOrderValue',
        'estimatedDispatchDays',
        'estimatedDeliveryDays',
        'shippingActive',
        'serviceablePincodes',
        'excludedPincodes',
        'shippingZones',
        'taxRate',
        'legalBusinessName',
        'businessAddress',
        'gstin',
        'stateCode',
        'stateName',
        'invoicePrefix',
        'invoiceContactPhone',
        'invoiceContactEmail',
        'pricesIncludeTax',
      ];
      for (const key of allowed) {
        if (req.body[key] !== undefined) {
          settings[key] = req.body[key];
        }
      }
      if (typeof req.body.metaPixelId === 'string') {
        const id = req.body.metaPixelId.trim();
        if (id && !/^\d{10,20}$/.test(id)) throw new ApiError(400, 'Meta Pixel ID should be 10–20 digits (find it in Meta Events Manager).');
        settings.metaPixelId = id;
      }
      // Social links: keep only well-formed http(s) URLs.
      if (req.body.socialLinks && typeof req.body.socialLinks === 'object') {
        for (const key of ['instagram', 'facebook', 'youtube', 'linkedin']) {
          const v = req.body.socialLinks[key];
          if (typeof v === 'string') {
            const url = v.trim();
            if (url && !/^https?:\/\/[^\s]+$/i.test(url)) throw new ApiError(400, `The ${key} link must start with https://`);
            settings.set(`socialLinks.${key}`, url);
          }
        }
      }
      // Installation teams: name required; leader phone stored as a 10-digit mobile number.
      if (Array.isArray(req.body.teams)) {
        if (req.body.teams.length > 30) throw new ApiError(400, 'You can add up to 30 teams.');
        settings.teams = req.body.teams.map((t, i) => {
          const name = String(t?.name || '').trim().slice(0, 60);
          if (!name) throw new ApiError(400, `Team ${i + 1} needs a name.`);
          const digits = String(t.leaderPhone || '').replace(/\D/g, '').slice(-10);
          if (digits && !/^[6-9]\d{9}$/.test(digits)) throw new ApiError(400, `Team "${name}": enter a valid 10-digit mobile number for the leader.`);
          return {
            ...(t._id && /^[a-f0-9]{24}$/i.test(String(t._id)) ? { _id: t._id } : {}),
            name,
            leaderName: String(t.leaderName || '').trim().slice(0, 80),
            leaderPhone: digits,
            members: String(t.members || '').trim().slice(0, 300),
            isActive: t.isActive !== false,
          };
        });
      }
      // Bill payment details and numbering.
      if (req.body.billing && typeof req.body.billing === 'object') {
        const b = req.body.billing;
        const str = (v, max) => String(v ?? '').trim().slice(0, max);
        const upiId = str(b.upiId, 80);
        if (upiId && !/^[\w.-]{2,}@[a-zA-Z][\w.-]{1,}$/.test(upiId)) throw new ApiError(400, 'UPI ID should look like yourname@okhdfcbank.');
        const ifsc = str(b.ifsc, 11).toUpperCase();
        if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new ApiError(400, 'IFSC should be 11 characters, e.g. HDFC0001234.');
        const prefix = (v, fallback) => {
          const p = str(v, 6).toUpperCase();
          if (p && !/^[A-Z0-9-]{1,6}$/.test(p)) throw new ApiError(400, 'Bill number prefixes can use letters, numbers and - (up to 6).');
          return p || fallback;
        };
        const rate = Number(b.defaultGstRate);
        settings.billing = {
          upiId,
          bankName: str(b.bankName, 80),
          accountName: str(b.accountName, 100),
          accountNumber: str(b.accountNumber, 30).replace(/\s/g, ''),
          ifsc,
          branch: str(b.branch, 100),
          taxPrefix: prefix(b.taxPrefix, 'PNG'),
          billPrefix: prefix(b.billPrefix, 'PNGB'),
          defaultGstRate: [0, 5, 12, 18, 28].includes(rate) ? rate : 18,
          terms: str(b.terms, 1500),
          onlinePay: b.onlinePay !== false,
        };
      }
      // Store only digits for WhatsApp; add India's code to a bare 10-digit mobile number.
      if (typeof req.body.whatsappNumber === 'string') {
        const digits = req.body.whatsappNumber.replace(/\D/g, '');
        settings.whatsappNumber = digits.length === 10 ? `91${digits}` : digits;
      }
    }
    await settings.save();
    return sendSuccess(res, 200, 'Store settings updated successfully', settings);
  } catch (error) {
    next(error);
  }
};

// 12. Admin Shipment Management APIs
const getAdminShipments = async (req, res, next) => {
  try {
    const { shipments, pagination } = await shipmentService.listAdminShipments(req.query);
    return sendSuccess(res, 200, 'Shipments fetched successfully', shipments, pagination);
  } catch (error) {
    next(error);
  }
};

const getAdminShipmentDetail = async (req, res, next) => {
  try {
    const { id } = req.params;
    const shipment = await Shipment.findById(id)
      .populate('order')
      .populate('user', 'firstName lastName email phone')
      .lean();
    if (!shipment) {
      throw new ApiError(404, 'Shipment not found');
    }
    return sendSuccess(res, 200, 'Shipment details fetched successfully', shipment);
  } catch (error) {
    next(error);
  }
};

const createAdminShipment = async (req, res, next) => {
  try {
    const { orderNumber } = req.params;
    const shipment = await shipmentService.createShipmentForOrder(orderNumber, req.body);
    return sendSuccess(res, 201, 'Shipment created successfully', shipment);
  } catch (error) {
    next(error);
  }
};

const updateAdminShipment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const shipment = await shipmentService.updateShipmentDetails(id, req.body);
    return sendSuccess(res, 200, 'Shipment updated successfully', shipment);
  } catch (error) {
    next(error);
  }
};

const dispatchAdminShipment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const shipment = await shipmentService.dispatchShipment(id, req.body);
    return sendSuccess(res, 200, 'Shipment dispatched successfully', shipment);
  } catch (error) {
    next(error);
  }
};

const deliverAdminShipment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const shipment = await shipmentService.deliverShipment(id, req.body);
    return sendSuccess(res, 200, 'Shipment marked as delivered successfully', shipment);
  } catch (error) {
    next(error);
  }
};

// 13. Admin Invoice Management APIs
const getAdminInvoices = async (req, res, next) => {
  try {
    const { invoices, pagination } = await invoiceService.listAdminInvoices(req.query);
    return sendSuccess(res, 200, 'Invoices fetched successfully', invoices, pagination);
  } catch (error) {
    next(error);
  }
};

const getAdminOrderInvoice = async (req, res, next) => {
  try {
    const { orderNumber } = req.params;
    const invoice = await invoiceService.getOrCreateInvoiceForOrder(orderNumber, null, true);

    if (req.query.format === 'pdf' || req.query.download === 'pdf') {
      const pdfBuffer = await invoiceService.generateInvoicePDFBuffer(invoice);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Invoice-${invoice.invoiceNumber}.pdf"`);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      return res.end(pdfBuffer);
    }

    return sendSuccess(res, 200, 'Invoice fetched successfully', invoice);
  } catch (error) {
    next(error);
  }
};

const downloadAdminOrderInvoice = async (req, res, next) => {
  try {
    const { orderNumber } = req.params;
    const invoice = await invoiceService.getOrCreateInvoiceForOrder(orderNumber, null, true);
    const pdfBuffer = await invoiceService.generateInvoicePDFBuffer(invoice);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Invoice-${invoice.invoiceNumber}.pdf"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.end(pdfBuffer);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getDashboardMetrics,
  getRevenueTrend,
  getAdminProducts,
  getAdminProductDetail,
  getAdminInventory,
  updateAdminInventory,
  getAdminOrders,
  getAdminOrderDetail,
  updateAdminOrderStatus,
  getAdminCustomers,
  getAdminCustomerDetail,
  toggleCustomerStatus,
  getAdminCoupons,
  createAdminCoupon,
  updateAdminCoupon,
  deleteAdminCoupon,
  getAdminReviews,
  getAdminReview,
  updateReviewStatus,
  deleteAdminReview,
  getAdminBanners,
  createAdminBanner,
  updateAdminBanner,
  deleteAdminBanner,
  getSalesReport,
  getInventoryReport,
  getAdminPayments,
  getAdminSettings,
  updateAdminSettings,
  getAdminShipments,
  getAdminShipmentDetail,
  createAdminShipment,
  updateAdminShipment,
  dispatchAdminShipment,
  deliverAdminShipment,
  getAdminInvoices,
  getAdminOrderInvoice,
  downloadAdminOrderInvoice,
};

