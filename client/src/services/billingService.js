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
export const getPublicBill = (token) => data(api.get(`/billing/bills/${token}`));
export const getPublicStatement = (token, params = {}) => data(api.get(`/billing/statements/${token}`, { params }));
export const publicBillPdfUrl = (token) => `${getApiBaseUrl()}/billing/bills/${token}/pdf`;
export const publicBillQrUrl = (token, v = '') => `${getApiBaseUrl()}/billing/bills/${token}/upi.svg${v ? `?v=${v}` : ''}`;
export const publicStatementQrUrl = (token, v = '') => `${getApiBaseUrl()}/billing/statements/${token}/upi.svg${v ? `?v=${v}` : ''}`;
export const searchBillProducts = (q) => data(api.get('/admin/billing/products', { params: { q } }));
