import api from './api';

export const createRazorpayOrder = async (addressId, couponCode = '', idempotencyKey = '') => {
  const response = await api.post('/payment/razorpay/create-order', { addressId, couponCode, idempotencyKey });
  return response.data;
};

/** Re-open payment for an order that is still awaiting payment. */
export const retryRazorpayPayment = async (orderNumber) => {
  const response = await api.post(`/payment/razorpay/retry/${encodeURIComponent(orderNumber)}`);
  return response.data;
};

export const verifyRazorpayPayment = async ({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
  const response = await api.post('/payment/razorpay/verify', {
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });
  return response.data;
};

export default {
  createRazorpayOrder,
  retryRazorpayPayment,
  verifyRazorpayPayment,
};
