const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/adminController');

const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { preventCache } = require('../middleware/cacheMiddleware');

// All Admin Endpoints Require Authentication + Admin Role + Anti-Caching
router.use(protect);
router.use(authorizeRoles('admin', 'ADMIN'));
router.use(preventCache);

// Dashboard & Metrics
router.get('/dashboard', getDashboardMetrics);
router.get('/dashboard/revenue', getRevenueTrend);

// Customer enquiries (custom orders are agreed with the customer before production)
const enquiryController = require('../controllers/enquiryController');
router.get('/enquiries', enquiryController.adminList);
router.post('/enquiries', enquiryController.adminCreateWalkIn);
router.get('/enquiry-payments', enquiryController.adminPaymentHistory);
router.get('/enquiry-payments/export', enquiryController.adminPaymentExport);
router.get('/enquiries/:enquiryNumber', enquiryController.adminDetail);
router.patch('/enquiries/:enquiryNumber', enquiryController.adminUpdate);
router.post('/enquiries/:enquiryNumber/payment-links', enquiryController.adminCreatePaymentLink);
router.post('/enquiries/:enquiryNumber/payments', enquiryController.adminRecordPayment);
router.post('/enquiries/:enquiryNumber/payments/sync', enquiryController.adminSyncPayments);
router.post('/enquiries/:enquiryNumber/payments/:paymentId/cancel', enquiryController.adminCancelPaymentLink);
// Printing + installation jobs
router.get('/jobs', enquiryController.adminListJobs);
router.patch('/enquiries/:enquiryNumber/work', enquiryController.adminUpdateWork);
router.post('/enquiries/:enquiryNumber/work/photos', enquiryController.adminAddWorkPhoto);
router.delete('/enquiries/:enquiryNumber/work/photos/:photoId', enquiryController.adminRemoveWorkPhoto);

// Billing: customer accounts (khata), bills with or without GST, payments, statements
const billing = require('../controllers/billingController');
router.get('/billing/summary', billing.summary);
router.get('/billing/parties', billing.listParties);
router.get('/billing/parties/search', billing.searchParties);
router.post('/billing/parties', billing.createParty);
router.get('/billing/parties/:id', billing.getParty);
router.patch('/billing/parties/:id', billing.updateParty);
router.get('/billing/parties/:id/statement', billing.partyStatement);
router.get('/billing/bills', billing.listBills);
router.get('/billing/bills/export', billing.exportBills);
router.post('/billing/bills', billing.createBill);
router.get('/billing/bills/:id', billing.getBill);
router.patch('/billing/bills/:id', billing.updateBill);
router.post('/billing/bills/:id/cancel', billing.cancelBill);
router.get('/billing/bills/:id/pdf', billing.billPdf);
router.get('/billing/draft/enquiry/:enquiryNumber', billing.draftFromEnquiry);
router.get('/billing/products', billing.searchProducts);
router.post('/billing/payments', billing.recordPayment);
router.post('/billing/payments/:id/void', billing.voidPayment);
router.get('/billing/payments', billing.listPayments);
router.get('/billing/payments/export', billing.exportPayments);
router.get('/billing/payments/:id/receipt', billing.getReceipt);
router.get('/billing/payments/:id/receipt/pdf', billing.receiptPdf);
router.get('/billing/parties/:id/statement/pdf', billing.statementPdf);
router.post('/billing/paylinks', billing.createPayLink);
router.post('/billing/paylinks/sync', billing.syncPayLinks);
router.post('/billing/paylinks/:id/cancel', billing.cancelPayLink);
router.get('/billing/activity', billing.listActivity);
router.post('/billing/activity/share', billing.logShare);
// Product & Inventory Management
router.get('/products', getAdminProducts);
router.get('/products/:id', getAdminProductDetail);
router.get('/inventory', getAdminInventory);
router.patch('/inventory/:id', updateAdminInventory);

// Order Management
router.get('/orders', getAdminOrders);
router.get('/orders/:orderNumber', getAdminOrderDetail);
router.patch('/orders/:orderNumber/status', updateAdminOrderStatus);

// Customer Management
router.get('/customers', getAdminCustomers);
router.get('/customers/:id', getAdminCustomerDetail);
router.patch('/customers/:id/status', toggleCustomerStatus);

// Coupon Management
router.get('/coupons', getAdminCoupons);
router.post('/coupons', createAdminCoupon);
router.patch('/coupons/:id', updateAdminCoupon);
router.delete('/coupons/:id', deleteAdminCoupon);

// Review Moderation
router.get('/reviews', getAdminReviews);
router.get('/reviews/:id', getAdminReview);
router.patch('/reviews/:id/status', updateReviewStatus);
router.delete('/reviews/:id', deleteAdminReview);

// Banner Management
router.get('/banners', getAdminBanners);
router.post('/banners', createAdminBanner);
router.patch('/banners/:id', updateAdminBanner);
router.delete('/banners/:id', deleteAdminBanner);

// Reports
router.get('/reports/sales', getSalesReport);
router.get('/reports/inventory', getInventoryReport);

// Payments (read-only overview)
router.get('/payments', getAdminPayments);

// Store Settings
router.get('/settings', getAdminSettings);
router.patch('/settings', updateAdminSettings);

// Shipment & Fulfillment Management
router.get('/shipments', getAdminShipments);
router.get('/shipments/:id', getAdminShipmentDetail);
router.post('/orders/:orderNumber/shipments', createAdminShipment);
router.patch('/shipments/:id', updateAdminShipment);
router.post('/shipments/:id/dispatch', dispatchAdminShipment);
router.post('/shipments/:id/deliver', deliverAdminShipment);

// Invoices Management
router.get('/invoices', getAdminInvoices);
router.get('/orders/:orderNumber/invoice', getAdminOrderInvoice);
router.get('/orders/:orderNumber/invoice/download', downloadAdminOrderInvoice);

module.exports = router;

