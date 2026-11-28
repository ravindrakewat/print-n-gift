import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { XCircle, RefreshCw, Package } from 'lucide-react';
import paymentService from '../services/paymentService';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { usePageTitle } from '../hooks/useCategories';
import { openRazorpayCheckout } from '../utils/razorpayCheckout';
import { errorMessage } from '../utils/format';

const PaymentFailed = () => {
  usePageTitle('Payment not completed');
  const [params] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { clearCart } = useCart();
  const orderNumber = params.get('order');
  const [message, setMessage] = useState(state?.message || '');
  const [busy, setBusy] = useState(false);

  const retry = async () => {
    setBusy(true);
    setMessage('');
    try {
      const session = (await paymentService.retryRazorpayPayment(orderNumber)).data;
      const result = await openRazorpayCheckout(session, user);
      if (result.status === 'paid') {
        clearCart({ silent: true });
        navigate(`/order-success/${orderNumber}`, { replace: true });
      } else if (result.status === 'failed') {
        setMessage(result.message);
      }
    } catch (err) {
      setMessage(errorMessage(err, 'This order can no longer be paid. Please place a new order.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container container-narrow page">
      <div className="card success-card">
        <div className="success-icon is-error" aria-hidden="true">
          <XCircle size={44} />
        </div>
        <h1 className="h1">Payment not completed</h1>
        <p className="muted">
          Your payment didn’t go through. If money was debited from your account, please don’t pay again — check your order in a few
          minutes: it will either be confirmed or the amount will be refunded.
        </p>
        {orderNumber && (
          <p className="order-ref">
            Order number <strong>{orderNumber}</strong>
          </p>
        )}
        {message && (
          <p className="alert alert-danger" role="alert">
            {message}
          </p>
        )}
        <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {orderNumber && (
            <button type="button" className="btn btn-primary" onClick={retry} disabled={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <RefreshCw size={16} />} Try payment again
            </button>
          )}
          {orderNumber ? (
            <Link to={`/orders/${orderNumber}`} className="btn">
              <Package size={16} /> View order
            </Link>
          ) : (
            <Link to="/cart" className="btn">
              Back to cart
            </Link>
          )}
        </div>
        <p className="text-xs muted">Unpaid orders are cancelled automatically after a while, and any coupon used is released.</p>
      </div>
    </div>
  );
};

export default PaymentFailed;
