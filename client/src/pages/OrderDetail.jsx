import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Package, FileDown, CreditCard, XCircle, Truck, ExternalLink, Star, Check } from 'lucide-react';
import orderService from '../services/orderService';
import paymentService from '../services/paymentService';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { ConfirmDialog, EmptyState, ErrorState, Modal, Skeleton, StatusBadge, Field } from '../components/ui';
import { ReviewForm } from '../components/product/detail/ProductReviews';
import { formatAddress } from '../components/account/AddressForm';
import { errorMessage, formatDate, formatDateTime, formatINR } from '../utils/format';
import { openRazorpayCheckout } from '../utils/razorpayCheckout';

const STEPS = [
  ['PLACED', 'Order placed'],
  ['CONFIRMED', 'Confirmed'],
  ['PACKED', 'Packed'],
  ['SHIPPED', 'Shipped'],
  ['DELIVERED', 'Delivered'],
];
const RANK = { PAYMENT_PENDING: -1, PLACED: 0, CONFIRMED: 1, PROCESSING: 1, PACKED: 2, SHIPPED: 3, DELIVERED: 4 };
const CANCELLABLE = ['PAYMENT_PENDING', 'PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED'];
const INVOICEABLE = ['PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED'];

const Timeline = ({ status }) => {
  const rank = RANK[status] ?? -1;
  return (
    <ol className="timeline" aria-label="Order progress">
      {STEPS.map(([key, label], i) => {
        const state = i < rank ? 'done' : i === rank ? 'current' : 'todo';
        return (
          <li key={key} className={`timeline-step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="timeline-dot" aria-hidden="true">
              {state === 'done' && <Check size={14} />}
            </span>
            <span className="timeline-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
};

const OrderDetail = () => {
  const { orderNumber } = useParams();
  usePageTitle(`Order ${orderNumber}`);
  const navigate = useNavigate();
  const { user } = useAuth();
  const [order, setOrder] = useState(null);
  const [shipment, setShipment] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [reviewItem, setReviewItem] = useState(null);
  const [reviewed, setReviewed] = useState(() => new Set());

  const load = useCallback(async () => {
    setError('');
    try {
      const [o, s] = await Promise.all([
        orderService.getOrderByNumber(orderNumber),
        orderService.getShipment(orderNumber).catch(() => ({ data: { hasShipment: false } })),
      ]);
      setOrder(o.data);
      setShipment(s.data?.hasShipment ? s.data : null);
      setStatus('ready');
    } catch (err) {
      setStatus(err.response?.status === 404 ? 'missing' : 'error');
      setError(errorMessage(err, 'We could not load this order.'));
    }
  }, [orderNumber]);

  useEffect(() => {
    load();
  }, [load]);

  if (status === 'loading') {
    return (
      <div className="container container-narrow page stack">
        <Skeleton width={260} height={36} />
        <Skeleton height={90} radius="var(--radius-lg)" />
        <Skeleton height={220} radius="var(--radius-lg)" />
      </div>
    );
  }
  if (status === 'missing') {
    return (
      <div className="container page">
        <EmptyState icon={Package} title="Order not found" message="Check the order number, or see all your orders." action={<Link to="/orders" className="btn btn-primary">My orders</Link>} />
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="container page">
        <ErrorState message={error} onRetry={load} />
      </div>
    );
  }

  const awaitingPayment = order.orderStatus === 'PAYMENT_PENDING' && order.paymentMethod === 'ONLINE';
  const cancelled = order.orderStatus === 'CANCELLED';
  const isCod = order.paymentMethod === 'COD';

  const payNow = async () => {
    setBusy('pay');
    setNotice('');
    try {
      const session = (await paymentService.retryRazorpayPayment(order.orderNumber)).data;
      const result = await openRazorpayCheckout(session, user);
      if (result.status === 'paid') navigate(`/order-success/${order.orderNumber}`, { replace: true });
      else if (result.status === 'failed') setNotice(result.message);
    } catch (err) {
      setNotice(errorMessage(err));
    } finally {
      setBusy('');
      load();
    }
  };

  const cancel = async () => {
    setBusy('cancel');
    try {
      await orderService.cancelOrder(order.orderNumber, cancelReason.trim());
      setCancelOpen(false);
      setNotice('Your order has been cancelled.');
      await load();
    } catch (err) {
      setNotice(errorMessage(err));
      setCancelOpen(false);
    } finally {
      setBusy('');
    }
  };

  const downloadInvoice = async () => {
    setBusy('invoice');
    try {
      const blob = await orderService.downloadInvoice(order.orderNumber);
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `Invoice-${order.orderNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      setNotice('The invoice is not available yet. Please try again later.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="container container-narrow page">
      <Breadcrumbs items={[{ label: 'My orders', link: '/orders' }, { label: `#${order.orderNumber}` }]} />

      <header className="order-head">
        <div>
          <h1 className="h1">Order #{order.orderNumber}</h1>
          <p className="muted text-sm">Placed {formatDateTime(order.createdAt)}</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <StatusBadge status={order.orderStatus} />
          <StatusBadge status={order.paymentStatus} kind="payment" />
        </div>
      </header>

      {notice && (
        <p className="alert alert-info" role="status" style={{ marginBottom: 'var(--space-4)' }}>
          {notice}
        </p>
      )}

      {awaitingPayment && (
        <div className="alert alert-warning order-banner" role="status">
          <CreditCard size={18} />
          <div style={{ flex: 1 }}>
            <strong>Payment pending.</strong> Complete payment to confirm your order. Unpaid orders are cancelled automatically after a while.
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={payNow} disabled={Boolean(busy)}>
            {busy === 'pay' && <span className="spinner" aria-hidden="true" />} Pay {formatINR(order.grandTotal)}
          </button>
        </div>
      )}

      {cancelled && (
        <div className="alert alert-danger order-banner" role="status">
          <XCircle size={18} />
          <div>
            <strong>This order was cancelled{order.cancelledAt ? ` on ${formatDate(order.cancelledAt)}` : ''}.</strong>
            {order.cancelReason && <div>Reason: {order.cancelReason}</div>}
            {['REFUND_PENDING', 'REFUNDED'].includes(order.paymentStatus) && (
              <div>{order.paymentStatus === 'REFUNDED' ? 'Your refund has been processed.' : 'Your refund is being processed.'}</div>
            )}
          </div>
        </div>
      )}

      {order.orderStatus === 'OUT_OF_STOCK_PENDING_REFUND' && (
        <div className="alert alert-danger order-banner" role="status">
          <XCircle size={18} />
          <div>
            <strong>Sorry — an item sold out before we could confirm your order.</strong> {order.paymentStatus === 'REFUNDED' ? 'Your refund has been processed.' : 'A full refund is being processed.'}
          </div>
        </div>
      )}

      {!cancelled && RANK[order.orderStatus] >= 0 && (
        <section className="card card-body" aria-label="Progress" style={{ marginBottom: 'var(--space-5)' }}>
          <Timeline status={order.orderStatus} />
        </section>
      )}

      {shipment && (
        <section className="card" aria-labelledby="tracking-heading" style={{ marginBottom: 'var(--space-5)' }}>
          <div className="card-header">
            <h2 id="tracking-heading" className="card-title row" style={{ gap: 8 }}>
              <Truck size={20} aria-hidden="true" /> Delivery tracking
            </h2>
            {shipment.trackingUrl && (
              <a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
                Track with courier <ExternalLink size={14} />
              </a>
            )}
          </div>
          <div className="card-body stack">
            <p className="text-sm">
              {shipment.carrier && (
                <>
                  Courier: <strong>{shipment.carrier}</strong>
                </>
              )}
              {shipment.awbNumber && (
                <>
                  {' '}
                  · AWB <strong>{shipment.awbNumber}</strong>
                </>
              )}
              {shipment.estimatedDeliveryAt && <> · Expected by {formatDate(shipment.estimatedDeliveryAt)}</>}
            </p>
            {shipment.trackingEvents?.length > 0 && (
              <ul className="tracking-events">
                {[...shipment.trackingEvents].reverse().map((e, i) => (
                  <li key={i}>
                    <strong>{e.description || e.status}</strong>
                    <span className="text-xs muted">
                      {formatDateTime(e.timestamp)}
                      {e.location ? ` · ${e.location}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <div className="order-grid">
        <section className="card" aria-labelledby="items-heading">
          <div className="card-header">
            <h2 id="items-heading" className="card-title">
              Items
            </h2>
          </div>
          <ul className="order-items">
            {order.items.map((i) => (
              <li key={i.product}>
                <img src={i.thumbnail || '/images/placeholder.svg'} alt="" width="64" height="64" loading="lazy" />
                <div style={{ minWidth: 0 }}>
                  <p className="order-item-name">{i.name}</p>
                  <p className="text-sm muted">
                    {formatINR(i.sellingPrice)} × {i.quantity}
                  </p>
                  {order.orderStatus === 'DELIVERED' &&
                    (reviewed.has(String(i.product)) ? (
                      <span className="badge badge-success">Review submitted</span>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReviewItem(i)} style={{ paddingInline: 0 }}>
                        <Star size={14} /> Write a review
                      </button>
                    ))}
                </div>
                <strong className="nowrap">{formatINR(i.subtotal)}</strong>
              </li>
            ))}
          </ul>
        </section>

        <aside className="stack">
          <section className="card card-body stack" aria-labelledby="pay-heading" style={{ '--stack': 'var(--space-3)' }}>
            <h2 id="pay-heading" className="card-title">
              Payment
            </h2>
            <dl className="summary-rows">
              <div>
                <dt>Subtotal</dt>
                <dd>{formatINR(order.subtotal)}</dd>
              </div>
              {order.discount > 0 && (
                <div className="summary-discount">
                  <dt>Discount{order.couponCode ? ` (${order.couponCode})` : ''}</dt>
                  <dd>−{formatINR(order.discount)}</dd>
                </div>
              )}
              <div>
                <dt>Delivery</dt>
                <dd>{order.shippingCharge ? formatINR(order.shippingCharge) : 'Free'}</dd>
              </div>
              {order.tax > 0 && (
                <div>
                  <dt>Tax</dt>
                  <dd>{formatINR(order.tax)}</dd>
                </div>
              )}
              <div className="summary-total">
                <dt>Total</dt>
                <dd>{formatINR(order.grandTotal)}</dd>
              </div>
            </dl>
            <p className="text-sm muted">{isCod ? 'Cash on delivery' : 'Paid online via Razorpay'}</p>
          </section>

          <section className="card card-body stack" aria-labelledby="addr-heading" style={{ '--stack': 'var(--space-2)' }}>
            <h2 id="addr-heading" className="card-title">
              Delivery address
            </h2>
            <p className="text-sm">
              <strong>{order.shippingAddress.fullName}</strong>
              <br />
              {formatAddress(order.shippingAddress)}
              <br />
              Phone: {order.shippingAddress.phone}
            </p>
          </section>

          <div className="stack" style={{ '--stack': 'var(--space-2)' }}>
            {INVOICEABLE.includes(order.orderStatus) && (
              <button type="button" className="btn btn-block" onClick={downloadInvoice} disabled={Boolean(busy)}>
                {busy === 'invoice' ? <span className="spinner" aria-hidden="true" /> : <FileDown size={16} />} Download invoice
              </button>
            )}
            {CANCELLABLE.includes(order.orderStatus) && (
              <button type="button" className="btn btn-danger-outline btn-block" onClick={() => setCancelOpen(true)} disabled={Boolean(busy)}>
                <XCircle size={16} /> Cancel order
              </button>
            )}
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this order?"
        message={order.paymentStatus === 'PAID' ? 'Your payment will be refunded to the original payment method.' : 'This can’t be undone.'}
        confirmLabel="Cancel order"
        tone="danger"
        busy={busy === 'cancel'}
        onConfirm={cancel}
        onCancel={() => setCancelOpen(false)}
      >
        <Field label="Reason (optional)" className="" hint="Helps us improve">
          <textarea className="textarea" value={cancelReason} maxLength={500} onChange={(e) => setCancelReason(e.target.value)} style={{ minHeight: 80 }} />
        </Field>
      </ConfirmDialog>

      <Modal open={Boolean(reviewItem)} onClose={() => setReviewItem(null)} title={reviewItem ? `Review: ${reviewItem.name}` : ''}>
        {reviewItem && (
          <ReviewForm
            productId={reviewItem.product}
            onSubmitted={() => {
              setReviewed((s) => new Set(s).add(String(reviewItem.product)));
              setReviewItem(null);
              setNotice('Thanks for your review! It will appear on the product once approved.');
            }}
          />
        )}
      </Modal>
    </div>
  );
};

export default OrderDetail;
