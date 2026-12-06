import api, { getApiBaseUrl } from './api';

const data = (p) => p.then((r) => r.data);

/* Admin */
export const billingSummary = () => data(api.get('/admin/billing/summary'));
export const listParties = (params = {}) => data(api.get('/admin/billing/parties', { params }));
export const searchParties = (q) => data(api.get('/admin/billing/parties/search', { params: { q } }));
export const createParty = (body) => data(api.post('/admin/billing/parties', body));
export const getParty = (id) => data(api.get(`/admin/billing/parties/${id}`));
export const updateParty = (id, body) => data(api.patch(`/admin/billing/parties/${id}`, body));
export const partyStatement = (id, params = {}) => data(api.get(`/admin/billing/parties/${id}/statement`, { params }));

export const listBills = (params = {}) => data(api.get('/admin/billing/bills', { params }));
export const createBill = (body) => data(api.post('/admin/billing/bills', body));
export const getBill = (id) => data(api.get(`/admin/billing/bills/${id}`));
export const updateBill = (id, body) => data(api.patch(`/admin/billing/bills/${id}`, body));
export const cancelBill = (id, reason) => data(api.post(`/admin/billing/bills/${id}/cancel`, { reason }));
export const draftFromEnquiry = (enquiryNumber) => data(api.get(`/admin/billing/draft/enquiry/${enquiryNumber}`));

export const recordBillPayment = (body) => data(api.post('/admin/billing/payments', body));
export const voidBillPayment = (id, reason) => data(api.post(`/admin/billing/payments/${id}/void`, { reason }));

/** Download a file from an admin endpoint (needs the login token, so not a plain link). */
const download = async (path, params, filename) => {
  const res = await api.get(path, { params, responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
export const exportBillsCsv = (params = {}) => download('/admin/billing/bills/export', params, `bills-${new Date().toISOString().slice(0, 10)}.csv`);
export const downloadBillPdf = (bill) => download(`/admin/billing/bills/${bill._id}/pdf`, {}, `${bill.billNumber.replace(/[^\w.-]+/g, '-')}.pdf`);

/* Public share links (no login) */
export const getPublicBill = (token, params = {}) => data(api.get(`/billing/bills/${token}`, { params }));
export const getPublicStatement = (token, params = {}) => data(api.get(`/billing/statements/${token}`, { params }));
export const publicBillPdfUrl = (token) => `${getApiBaseUrl()}/billing/bills/${token}/pdf`;
export const publicBillQrUrl = (token, v = '') => `${getApiBaseUrl()}/billing/bills/${token}/upi.svg${v ? `?v=${v}` : ''}`;
export const publicStatementQrUrl = (token, v = '') => `${getApiBaseUrl()}/billing/statements/${token}/upi.svg${v ? `?v=${v}` : ''}`;
export const searchBillProducts = (q) => data(api.get('/admin/billing/products', { params: { q } }));

/* Receipts, payments register, payment links, activity */
export const listBillPayments = (params = {}) => data(api.get('/admin/billing/payments', { params }));
export const exportPaymentsCsv = (params = {}) => download('/admin/billing/payments/export', params, `payments-${new Date().toISOString().slice(0, 10)}.csv`);
export const downloadReceiptPdf = (payment) => download(`/admin/billing/payments/${payment._id}/receipt/pdf`, {}, `${String(payment.receiptNumber || 'receipt').replace(/[^\w.-]+/g, '-')}.pdf`);
export const downloadStatementPdf = (party, range = {}) => download(`/admin/billing/parties/${party._id}/statement/pdf`, range, `statement-${String(party.firmName || party.name).replace(/[^\w.-]+/g, '-')}-${range.from || ''}-${range.to || ''}.pdf`);
export const createPayLink = (body) => data(api.post('/admin/billing/paylinks', body));
export const syncPayLinks = (body) => data(api.post('/admin/billing/paylinks/sync', body));
export const cancelPayLink = (id) => data(api.post(`/admin/billing/paylinks/${id}/cancel`));
export const listActivity = (params) => data(api.get('/admin/billing/activity', { params }));
/** Note a share in the activity log (fire and forget). */
export const logShare = (body) => api.post('/admin/billing/activity/share', body).catch(() => {});

export const getPublicReceipt = (token, params = {}) => data(api.get(`/billing/receipts/${token}`, { params }));
export const publicReceiptPdfUrl = (token) => `${getApiBaseUrl()}/billing/receipts/${token}/pdf`;
export const publicStatementPdfUrl = (token, range = {}) => `${getApiBaseUrl()}/billing/statements/${token}/pdf?${new URLSearchParams(range).toString()}`;
export const payBillOnline = (token) => data(api.post(`/billing/bills/${token}/pay`));
export const payAccountOnline = (token, amount) => data(api.post(`/billing/statements/${token}/pay`, { amount }));
export const confirmOnlinePayment = (params) => data(api.post('/billing/pay/callback', params));
