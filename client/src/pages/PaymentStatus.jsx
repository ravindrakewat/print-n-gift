import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, AlertTriangle, MessageCircle, ArrowRight } from 'lucide-react';
import { confirmPaymentCallback } from '../services/enquiryService';
import { useAuth } from '../context/AuthContext';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import { errorMessage, formatINR } from '../utils/format';
import { whatsappLink } from '../utils/enquiry';
import { track } from '../utils/tracking';
import { t } from '../i18n';

/**
 * Razorpay sends the customer here after a payment link. The server verifies Razorpay's
 * signature and confirms the payment, so the customer sees the result immediately.
 */
const PaymentStatus = () => {
  usePageTitle('Payment status');
  const [params] = useSearchParams();
  const { isAuthenticated } = useAuth();
  const settings = useStoreSettings();
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const body = Object.fromEntries(
      ['razorpay_payment_id', 'razorpay_payment_link_id', 'razorpay_payment_link_reference_id', 'razorpay_payment_link_status', 'razorpay_signature'].map((k) => [k, params.get(k) || ''])
    );
    confirmPaymentCallback(body)
      .then((res) => {
        setState({ loading: false, data: res.data, error: '' });
        if (res.data?.status === 'PAID') track('Purchase', { value: res.data.amount, currency: 'INR' });
      })
      .catch((err) => setState({ loading: false, data: null, error: errorMessage(err, 'We could not confirm this payment.') }));
  }, [params]);

  const { loading, data, error } = state;
  const paid = data?.status === 'PAID';
  const linkStatus = params.get('razorpay_payment_link_status');
  const wa = whatsappLink(settings.whatsappNumber, data ? `Hi Print-N-Gift! About the payment for my enquiry ${data.enquiryNumber}.` : 'Hi Print-N-Gift! I have a question about my payment.');
  const balance = data && data.quotedAmount != null ? Math.max(0, data.quotedAmount - data.amountPaid) : null;

  return (
    <div className="container container-narrow page">
      <div className="card success-card">
        {loading ? (
          <>
            <span className="spinner" aria-hidden="true" style={{ width: 40, height: 40 }} />
            <p className="muted">{t("Confirming your payment…")}</p>
          </>
        ) : paid ? (
          <>
            <div className="success-icon" aria-hidden="true">
              <CheckCircle2 size={44} />
            </div>
            <h1 className="h1">Payment received — thank you{data.name ? `, ${data.name}` : ''}!</h1>
            <p className="muted">
              We received <strong>{formatINR(data.amount)}</strong> for enquiry <strong>{data.enquiryNumber}</strong>. Your order is confirmed and our team will keep you updated.
            </p>
            {balance > 0 && <p className="order-ref">Balance due <strong>{formatINR(balance)}</strong></p>}
          </>
        ) : (
          <>
            <div className="success-icon is-error" aria-hidden="true">
              {linkStatus === 'paid' ? <Clock size={40} /> : <AlertTriangle size={40} />}
            </div>
            <h1 className="h1">{linkStatus === 'paid' ? 'Payment is being confirmed' : 'Payment not completed'}</h1>
            <p className="muted">
              {error ||
                (linkStatus === 'paid'
                  ? 'Your bank has accepted the payment. It will appear on your enquiry within a few minutes.'
                  : 'No money was taken. You can open the payment link again to try once more.')}
            </p>
          </>
        )}

        {!loading && (
          <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp">
                <MessageCircle size={16} /> {t("WhatsApp us")}
              </a>
            )}
            {isAuthenticated && data?.enquiryNumber ? (
              <Link to={`/enquiries/${data.enquiryNumber}`} className="btn btn-primary">
                View my enquiry <ArrowRight size={16} />
              </Link>
            ) : (
              <Link to="/shop" className="btn btn-primary">
                Continue browsing <ArrowRight size={16} />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PaymentStatus;
