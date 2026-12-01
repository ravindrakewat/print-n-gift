import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Package, ArrowRight } from 'lucide-react';
import orderService from '../services/orderService';
import { usePageTitle } from '../hooks/useCategories';
import { ErrorState, Skeleton, StatusBadge } from '../components/ui';
import { formatAddress } from '../components/account/AddressForm';
import { errorMessage, formatINR } from '../utils/format';

const OrderSuccess = () => {
  const { orderNumber } = useParams();
  usePageTitle('Order placed');
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    orderService
      .getOrderByNumber(orderNumber)
      .then((res) => setOrder(res.data))
      .catch((err) => setError(errorMessage(err, 'We could not load your order details.')));
  };
  useEffect(load, [orderNumber]);

  if (error) {
    return (
      <div className="container page">
        <ErrorState message={error} onRetry={load} />
      </div>
    );
  }

  const isCod = order?.paymentMethod === 'COD';
  const paid = order?.paymentStatus === 'PAID';

  return (
    <div className="container container-narrow page">
      <div className="card success-card">
        <div className="success-icon" aria-hidden="true">
          <CheckCircle2 size={44} />
        </div>
        <h1 className="h1">Thank you! Your order is placed</h1>
        <p className="muted">
          We’ll start printing your order right away. You’ll find updates under <Link to="/orders" className="link">My orders</Link>.
        </p>
        <p className="order-ref">
          Order number <strong>{orderNumber}</strong>
        </p>

        {!order ? (
          <div className="stack" style={{ width: '100%' }}>
            <Skeleton height={18} />
            <Skeleton height={18} width="70%" />
            <Skeleton height={60} />
          </div>
        ) : (
          <div className="success-grid">
            <div>
              <h2 className="success-label">Delivering to</h2>
              <p>
                <strong>{order.shippingAddress.fullName}</strong>
                <br />
                {formatAddress(order.shippingAddress)}
                <br />
                Phone: {order.shippingAddress.phone}
              </p>
            </div>
            <div>
              <h2 className="success-label">Payment</h2>
              <p className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {isCod ? 'Cash on delivery' : 'Paid online'} <StatusBadge status={order.paymentStatus} kind="payment" />
              </p>
              <p className="row" style={{ gap: 8, marginTop: 6 }}>
                Status <StatusBadge status={order.orderStatus} />
              </p>
            </div>
            <div className="success-items">
              <h2 className="success-label">Items</h2>
              <ul>
                {order.items.map((i) => (
                  <li key={i.product}>
                    <span>
                      {i.name} <span className="muted">× {i.quantity}</span>
                    </span>
                    <span>{formatINR(i.subtotal)}</span>
                  </li>
                ))}
              </ul>
              <dl className="summary-rows" style={{ marginTop: 'var(--space-4)' }}>
                {order.discount > 0 && (
                  <div className="summary-discount">
                    <dt>Discount</dt>
                    <dd>−{formatINR(order.discount)}</dd>
                  </div>
                )}
                <div>
                  <dt>Delivery</dt>
                  <dd>{order.shippingCharge ? formatINR(order.shippingCharge) : 'Free'}</dd>
                </div>
                <div className="summary-total">
                  <dt>{paid ? 'Total paid' : isCod ? 'To pay on delivery' : 'Total'}</dt>
                  <dd>{formatINR(order.grandTotal)}</dd>
                </div>
              </dl>
            </div>
          </div>
        )}

        <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          <Link to={`/orders/${orderNumber}`} className="btn">
            <Package size={16} /> Track this order
          </Link>
          <Link to="/shop" className="btn btn-primary">
            Continue shopping <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
};

export default OrderSuccess;
