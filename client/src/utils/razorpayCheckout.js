import paymentService from '../services/paymentService';
import { siteConfig } from '../config/siteConfig';

/** A random key identifying one checkout attempt (sent as the idempotency key). */
export const newCheckoutKey = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
};

let scriptPromise = null;
/** Load Razorpay's checkout script on demand instead of on every page. */
export const loadRazorpay = () => {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve(true);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        scriptPromise = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
};

/**
 * Open the Razorpay window for a payment session returned by create-order or retry.
 *
 * Resolves with one of:
 *   { status: 'paid', order }       payment verified by the server
 *   { status: 'dismissed' }         customer closed the window (order stays payable)
 *   { status: 'failed', message }   verification failed or the gateway couldn't load
 *
 * Failed attempts inside the window are left to Razorpay, which lets the customer retry with
 * another method. We only stop when the window closes or a payment succeeds.
 */
export const openRazorpayCheckout = async (session, user) => {
  const loaded = await loadRazorpay();
  if (!loaded || !window.Razorpay) {
    return { status: 'failed', message: 'The payment gateway could not be loaded. Check your connection and try again.' };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const rzp = new window.Razorpay({
      key: session.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
      amount: session.amount,
      currency: session.currency || 'INR',
      name: siteConfig.name,
      description: `Order #${session.orderNumber}`,
      order_id: session.razorpayOrderId,
      prefill: {
        name: user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.name || '' : '',
        email: user?.email || '',
        contact: user?.phone || '',
      },
      theme: { color: '#7a3e2b' },
      retry: { enabled: true, max_count: 4 },
      modal: {
        confirm_close: true,
        ondismiss: () => finish({ status: 'dismissed' }),
      },
      handler: async (response) => {
        try {
          const res = await paymentService.verifyRazorpayPayment({
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          });
          finish({ status: 'paid', order: res.data });
        } catch (err) {
          finish({
            status: 'failed',
            message: err.response?.data?.message || 'We could not confirm your payment.',
            orderNumber: err.response?.data?.data?.orderNumber,
          });
        }
      },
    });
    rzp.open();
  });
};
