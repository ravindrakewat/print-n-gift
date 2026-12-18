import api from './api';
import { getAttribution, trackLead } from '../utils/tracking';

/**
 * Send a customisation / quote request. Works for guests and signed-in customers. The ad or
 * campaign that brought the visitor is attached automatically. Meta receives a Lead event only
 * after the server has accepted the enquiry (a failed request throws before it), once per enquiry.
 */
export const createEnquiry = async (payload) => {
  const res = (await api.post('/enquiries', { attribution: getAttribution(), ...payload })).data;
  trackLead(res?.data?.enquiryNumber, payload.source || 'enquiry');
  return res;
};

export const getMyEnquiries = async (params = {}) => (await api.get('/enquiries/mine', { params })).data;

export const getMyEnquiry = async (enquiryNumber) => (await api.get(`/enquiries/mine/${encodeURIComponent(enquiryNumber)}`)).data;

/* Admin */
export const adminListEnquiries = async (params = {}) => (await api.get('/admin/enquiries', { params })).data;

export const adminGetEnquiry = async (enquiryNumber) => (await api.get(`/admin/enquiries/${encodeURIComponent(enquiryNumber)}`)).data;

export const adminUpdateEnquiry = async (enquiryNumber, data) =>
  (await api.patch(`/admin/enquiries/${encodeURIComponent(enquiryNumber)}`, data)).data;

/* Payments */
const enc = encodeURIComponent;
export const adminCreatePaymentLink = async (n, data) => (await api.post(`/admin/enquiries/${enc(n)}/payment-links`, data)).data;
export const adminRecordPayment = async (n, data) => (await api.post(`/admin/enquiries/${enc(n)}/payments`, data)).data;
export const adminCancelPaymentLink = async (n, paymentId) => (await api.post(`/admin/enquiries/${enc(n)}/payments/${enc(paymentId)}/cancel`)).data;
export const adminSyncPayments = async (n) => (await api.post(`/admin/enquiries/${enc(n)}/payments/sync`)).data;
/** Customer returned from Razorpay: confirm the payment using Razorpay's signed parameters. */
export const confirmPaymentCallback = async (params) => (await api.post('/enquiries/payment-callback', params)).data;

export default { createEnquiry, getMyEnquiries, getMyEnquiry, adminListEnquiries, adminGetEnquiry, adminUpdateEnquiry };

/* Jobs: printing + installation */
export const adminListJobs = async () => (await api.get('/admin/jobs')).data;
export const adminUpdateWork = async (n, data) => (await api.patch(`/admin/enquiries/${enc(n)}/work`, data)).data;
export const adminAddWorkPhoto = async (n, data) => (await api.post(`/admin/enquiries/${enc(n)}/work/photos`, data)).data;
export const adminRemoveWorkPhoto = async (n, photoId) => (await api.delete(`/admin/enquiries/${enc(n)}/work/photos/${enc(photoId)}`)).data;
