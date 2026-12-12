import React, { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AnnouncementBar from './components/layout/AnnouncementBar';
import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import PageLoader from './components/common/PageLoader';
import ProtectedRoute from './components/common/ProtectedRoute';
import Toast from './components/common/Toast';
import ErrorBoundary from './components/common/ErrorBoundary';
import WhatsAppButton from './components/common/WhatsAppButton';
import ScrollUI from './components/common/ScrollUI';
import Tracking from './components/common/Tracking';
import { QuickEnquiryProvider } from './components/enquiry/QuickEnquiry';
import { LanguageProvider, useT, t } from './i18n';

import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';

// Route-based code splitting for Customer Storefront
const Home = lazy(() => import('./pages/Home'));
const Shop = lazy(() => import('./pages/Shop'));
const Category = lazy(() => import('./pages/Category'));
const ProductDetails = lazy(() => import('./pages/ProductDetails'));
const SearchResults = lazy(() => import('./pages/SearchResults'));
const Cart = lazy(() => import('./pages/Cart'));
const Wishlist = lazy(() => import('./pages/Wishlist'));
const Enquiry = lazy(() => import('./pages/Enquiry'));
const EnquirySuccess = lazy(() => import('./pages/EnquirySuccess'));
const MyEnquiriesList = lazy(() => import('./pages/MyEnquiries').then((m) => ({ default: m.MyEnquiriesList })));
const MyEnquiryDetail = lazy(() => import('./pages/MyEnquiries').then((m) => ({ default: m.MyEnquiryDetail })));
const OrderSuccess = lazy(() => import('./pages/OrderSuccess'));
const PaymentFailed = lazy(() => import('./pages/PaymentFailed'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Profile = lazy(() => import('./pages/Profile'));
const OrderHistory = lazy(() => import('./pages/OrderHistory'));
const OrderDetail = lazy(() => import('./pages/OrderDetail'));
const Notifications = lazy(() => import('./pages/Notifications'));
const NotFound = lazy(() => import('./pages/NotFound'));
const Legal = lazy(() => import('./pages/Legal'));
const Contact = lazy(() => import('./pages/Contact'));
const Hoarding = lazy(() => import('./pages/Hoarding'));
const PaymentStatus = lazy(() => import('./pages/PaymentStatus'));

// Route-based code splitting for Admin Panel
const AdminLayout = lazy(() => import('./components/admin/AdminLayout'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const AdminEnquiries = lazy(() => import('./pages/admin/AdminEnquiries'));
const AdminEnquiryDetail = lazy(() => import('./pages/admin/AdminEnquiryDetail'));
const AdminWalkIn = lazy(() => import('./pages/admin/AdminWalkIn'));
const AdminJobs = lazy(() => import('./pages/admin/AdminJobs'));
const AdminReceipt = lazy(() => import('./pages/admin/AdminReceipt'));
const AdminProducts = lazy(() => import('./pages/admin/AdminProducts'));
const AdminProductCreate = lazy(() => import('./pages/admin/AdminProductCreate'));
const AdminProductEdit = lazy(() => import('./pages/admin/AdminProductEdit'));
const AdminCategories = lazy(() => import('./pages/admin/AdminCategories'));
const AdminInventory = lazy(() => import('./pages/admin/AdminInventory'));
const AdminOrders = lazy(() => import('./pages/admin/AdminOrders'));
const AdminOrderDetail = lazy(() => import('./pages/admin/AdminOrderDetail'));
const AdminCustomers = lazy(() => import('./pages/admin/AdminCustomers'));
const AdminCustomerDetail = lazy(() => import('./pages/admin/AdminCustomerDetail'));
const AdminCoupons = lazy(() => import('./pages/admin/AdminCoupons'));
const AdminReviews = lazy(() => import('./pages/admin/AdminReviews'));
const AdminBanners = lazy(() => import('./pages/admin/AdminBanners'));
const AdminReports = lazy(() => import('./pages/admin/AdminReports'));
const AdminSettings = lazy(() => import('./pages/admin/AdminSettings'));
const AdminShipments = lazy(() => import('./pages/admin/AdminShipments'));
const AdminInvoices = lazy(() => import('./pages/admin/AdminInvoices'));
const AdminPayments = lazy(() => import('./pages/admin/AdminPayments'));
const AdminBills = lazy(() => import('./pages/admin/AdminBills'));
const AdminBillForm = lazy(() => import('./pages/admin/AdminBillForm'));
const AdminBillDetail = lazy(() => import('./pages/admin/AdminBillDetail'));
const AdminParties = lazy(() => import('./pages/admin/AdminParties'));
const AdminPartyDetail = lazy(() => import('./pages/admin/AdminPartyDetail'));
const BillView = lazy(() => import('./pages/BillView'));
const StatementView = lazy(() => import('./pages/BillView').then((m) => ({ default: m.StatementView })));
const ReceiptView = lazy(() => import('./pages/BillView').then((m) => ({ default: m.ReceiptView })));
const AdminBillPayments = lazy(() => import('./pages/admin/AdminBillPayments'));
const AdminStaff = lazy(() => import('./pages/admin/AdminStaff'));
const AdminStaffDetail = lazy(() => import('./pages/admin/AdminStaffDetail'));
const AdminSalarySlip = lazy(() => import('./pages/admin/AdminSalarySlip'));
const AdminAttendance = lazy(() => import('./pages/admin/AdminAttendance'));
const AdminSalary = lazy(() => import('./pages/admin/AdminSalary'));
const AdminMe = lazy(() => import('./pages/admin/AdminMe'));
const AdminHome = lazy(() => import('./pages/admin/AdminHome'));

function CustomerLayout({ children }) {
  const location = useLocation();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <a href="#main" className="skip-link">
        {t('Skip to content')}
      </a>
      <AnnouncementBar />
      <Header />
      <main id="main" tabIndex={-1} style={{ flex: 1, outline: 'none' }}>
        {/* Keyed by path so an error on one page doesn't stick after navigating away. */}
        <ErrorBoundary key={location.pathname}>
          {/* Keyed wrapper: each page fades in once on arrival. */}
          <div className="page-fade">{children}</div>
        </ErrorBoundary>
      </main>
      <Footer />
      <WhatsAppButton />
      <ScrollUI />
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <AppShell />
      </LanguageProvider>
    </ErrorBoundary>
  );
}

/** Everything below re-renders when the language changes, so all text switches at once. */
function AppShell() {
  useT();
  return (
    <>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <Tracking />
              <QuickEnquiryProvider>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  {/* Bills and statements shared with customers (no login, no store layout). */}
                  <Route path="/bill/:token" element={<BillView />} />
                  <Route path="/statement/:token" element={<StatementView />} />
                  <Route path="/receipt/:token" element={<ReceiptView />} />

                  {/* Printable receipt: admin only, without the admin layout. */}
                  <Route
                    path="/admin/receipt/:enquiryNumber"
                    element={
                      <ProtectedRoute allowedRoles={['admin', 'ADMIN', 'staff']}>
                        <AdminReceipt />
                      </ProtectedRoute>
                    }
                  />

                  {/* Admin Area (Protected & Separated Layout) */}
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute allowedRoles={['admin', 'ADMIN', 'staff']}>
                        <AdminLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<AdminHome />} />
                    <Route path="me" element={<AdminMe />} />
                    <Route path="staff" element={<AdminStaff />} />
                    <Route path="staff/:id" element={<AdminStaffDetail />} />
                    <Route path="staff/:id/slip/:month" element={<AdminSalarySlip />} />
                    <Route path="attendance" element={<AdminAttendance />} />
                    <Route path="salary" element={<AdminSalary />} />
                    <Route path="dashboard" element={<AdminDashboard />} />
                    <Route path="enquiries" element={<AdminEnquiries />} />
                    <Route path="enquiries/new" element={<AdminWalkIn />} />
                    <Route path="enquiries/:enquiryNumber" element={<AdminEnquiryDetail />} />
                    <Route path="jobs" element={<AdminJobs />} />
                    <Route path="products" element={<AdminProducts />} />
                    <Route path="products/new" element={<AdminProductCreate />} />
                    <Route path="products/:id/edit" element={<AdminProductEdit />} />
                    <Route path="categories" element={<AdminCategories />} />
                    <Route path="inventory" element={<AdminInventory />} />
                    <Route path="orders" element={<AdminOrders />} />
                    <Route path="orders/:orderNumber" element={<AdminOrderDetail />} />
                    <Route path="shipments" element={<AdminShipments />} />
                    <Route path="invoices" element={<AdminInvoices />} />
                    <Route path="payments" element={<AdminPayments />} />
                    <Route path="bills" element={<AdminBills />} />
                    <Route path="bills/new" element={<AdminBillForm />} />
                    <Route path="bills/:id" element={<AdminBillDetail />} />
                    <Route path="bills/:id/edit" element={<AdminBillForm />} />
                    <Route path="parties" element={<AdminParties />} />
                    <Route path="parties/:id" element={<AdminPartyDetail />} />
                    <Route path="receipts" element={<AdminBillPayments />} />
                    <Route path="customers" element={<AdminCustomers />} />
                    <Route path="customers/:id" element={<AdminCustomerDetail />} />
                    <Route path="coupons" element={<AdminCoupons />} />
                    <Route path="reviews" element={<AdminReviews />} />
                    <Route path="banners" element={<AdminBanners />} />
                    <Route path="reports" element={<AdminReports />} />
                    <Route path="settings" element={<AdminSettings />} />
                  </Route>

                  {/* Customer Storefront Area */}
                  <Route
                    path="*"
                    element={
                      <CustomerLayout>
                        <Routes>
                          <Route path="/" element={<Home />} />
                          <Route path="/shop" element={<Shop />} />
                          <Route path="/category/:slug" element={<Category />} />
                          <Route path="/product/:slug" element={<ProductDetails />} />
                          <Route path="/search" element={<SearchResults />} />
                          <Route path="/cart" element={<Cart />} />
                          <Route path="/wishlist" element={<Wishlist />} />
                          <Route path="/login" element={<Login />} />
                          <Route path="/register" element={<Register />} />
                          <Route path="/forgot-password" element={<ForgotPassword />} />
                          <Route path="/reset-password" element={<ResetPassword />} />

                          <Route path="/enquiry" element={<Enquiry />} />
                          <Route path="/contact" element={<Contact />} />
                          <Route path="/hoarding" element={<Hoarding />} />
                          <Route path="/category/hoarding-signage" element={<Navigate to="/hoarding" replace />} />
                          <Route path="/payment-status" element={<PaymentStatus />} />
                          <Route path="/privacy-policy" element={<Legal page="privacy" />} />
                          <Route path="/terms" element={<Legal page="terms" />} />
                          <Route path="/refund-policy" element={<Legal page="refund" />} />
                          <Route path="/enquiry-sent/:enquiryNumber" element={<EnquirySuccess />} />
                          {/* Orders are agreed with the team after an enquiry; there is no direct checkout. */}
                          <Route path="/checkout" element={<Navigate to="/enquiry?from=cart" replace />} />
                          <Route
                            path="/enquiries"
                            element={
                              <ProtectedRoute>
                                <MyEnquiriesList />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/enquiries/:enquiryNumber"
                            element={
                              <ProtectedRoute>
                                <MyEnquiryDetail />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/order-success/:orderNumber"
                            element={
                              <ProtectedRoute>
                                <OrderSuccess />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/payment-failed"
                            element={
                              <ProtectedRoute>
                                <PaymentFailed />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/profile"
                            element={
                              <ProtectedRoute>
                                <Profile />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/orders"
                            element={
                              <ProtectedRoute>
                                <OrderHistory />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/orders/:orderNumber"
                            element={
                              <ProtectedRoute>
                                <OrderDetail />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/notifications"
                            element={
                              <ProtectedRoute>
                                <Notifications />
                              </ProtectedRoute>
                            }
                          />

                          <Route path="*" element={<NotFound />} />
                        </Routes>
                      </CustomerLayout>
                    }
                  />
                </Routes>
              </Suspense>
              </QuickEnquiryProvider>
              <Toast />
            </Router>
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </>
  );
}

export default App;
