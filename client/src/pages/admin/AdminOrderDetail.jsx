import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Package, Truck, PackageCheck, XCircle, Banknote, RotateCcw, FileDown, ExternalLink } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { ConfirmDialog, ErrorState, Field, Modal, Skeleton, StatusBadge } from '../../components/ui';
import { formatAddress } from '../../components/account/AddressForm';
import { errorMessage, formatDateTime, formatINR } from '../../utils/format';

/** Mirrors the server's ADMIN_TRANSITIONS so only valid next steps are offered. */
const NEXT = {
  PAYMENT_PENDING: [],
  PLACED: ['CONFIRMED'],
  CONFIRMED: ['PACKED'],
  PROCESSING: ['PACKED'],
  PACKED: [],
  SHIPPED: ['DELIVERED'],
};
const CANCELLABLE = ['PAYMENT_PENDING', 'PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED', 'OUT_OF_STOCK_PENDING_REFUND'];
const ACTION_LABEL = { CONFIRMED: ['Confirm order', CheckCircle2], PACKED: ['Mark packed', Package], DELIVERED: ['Mark delivered', PackageCheck] };

const ShipmentForm = ({ initial = {}, onSubmit, submitLabel, busy }) => {
  const [form, setForm] = useState({
    carrier: initial.carrier || '',
    awbNumber: initial.awbNumber || '',
    trackingUrl: initial.trackingUrl || '',
    estimatedDeliveryAt: initial.estimatedDeliveryAt ? String(initial.estimatedDeliveryAt).slice(0, 10) : '',
  });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(form);
      }}
    >
      <div className="form-grid">
        <Field label="Courier" required>
          <input className="input" value={form.carrier} onChange={set('carrier')} placeholder="e.g. Blue Dart, Delhivery, own delivery" />
        </Field>
        <Field label="AWB / tracking number">
          <input className="input" value={form.awbNumber} onChange={set('awbNumber')} />
        </Field>
        <Field label="Tracking link" hint="Must start with https://">
          <input className="input" type="url" value={form.trackingUrl} onChange={set('trackingUrl')} />
        </Field>
        <Field label="Expected delivery">
          <input className="input" type="date" value={form.estimatedDeliveryAt} onChange={set('estimatedDeliveryAt')} />
        </Field>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="submit" className="btn btn-primary" disabled={busy || !form.carrier.trim()}>
          {busy && <span className="spinner" aria-hidden="true" />} {submitLabel}
        </button>
      </div>
    </form>
  );
};

const AdminOrderDetail = () => {
  const { orderNumber } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(null); // { kind, ... }
  const [cancelReason, setCancelReason] = useState('');
  const [shipOpen, setShipOpen] = useState(false);
  const [toast, toastNode] = useToast();

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminService.getAdminOrderDetail(orderNumber);
      setData(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load this order.'));
    }
  }, [orderNumber]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (key, fn, success) => {
    setBusy(key);
    try {
      await fn();
      toast(success);
      setConfirm(null);
      setShipOpen(false);
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) {
    return (
      <div className="stack">
        <Skeleton width={320} height={36} />
        <Skeleton height={140} radius="var(--radius-md)" />
        <Skeleton height={260} radius="var(--radius-md)" />
      </div>
    );
  }

  const { order, payment, shipment } = data;
  const isOnline = order.paymentMethod === 'ONLINE';
  const fulfillable = !isOnline || order.paymentStatus === 'PAID';
  const nextSteps = fulfillable ? NEXT[order.orderStatus] || [] : [];
  const setStatus = (orderStatus, extra = {}) => adminService.updateAdminOrderStatus(order.orderNumber, { orderStatus, ...extra });
  const setPayment = (paymentStatus) => adminService.updateAdminOrderStatus(order.orderNumber, { paymentStatus });
  const canShip = fulfillable && ['PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED'].includes(order.orderStatus);

  const downloadInvoice = () =>
    run(
      'invoice',
      async () => {
        const blob = await adminService.downloadAdminOrderInvoice(order.orderNumber);
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      },
      'Invoice opened'
    );

  return (
    <>
      <PageHeader
        back={{ to: '/admin/orders', label: 'Orders' }}
        title={`Order #${order.orderNumber}`}
        description={`Placed ${formatDateTime(order.createdAt)}${order.user ? ` by ${order.user.firstName} ${order.user.lastName}` : ''}`}
        actions={
          <div className="row" style={{ gap: 6 }}>
            <StatusBadge status={order.orderStatus} />
            <StatusBadge status={order.paymentStatus} kind="payment" />
          </div>
        }
      />

      {isOnline && order.orderStatus === 'PAYMENT_PENDING' && (
        <p className="alert alert-warning" style={{ marginBottom: 'var(--space-5)' }}>
          The customer hasn’t paid yet. This order can’t be fulfilled until Razorpay confirms payment; unpaid orders are cancelled automatically.
        </p>
      )}
      {order.paymentStatus === 'REFUND_PENDING' && (
        <p className="alert alert-danger" style={{ marginBottom: 'var(--space-5)' }}>
          A refund of {formatINR(payment?.refundAmount || order.grandTotal)} is owed to the customer. Issue it in the Razorpay dashboard
          {payment?.providerPaymentId ? ` (payment ${payment.providerPaymentId})` : ''}, then mark it refunded here.
        </p>
      )}

      <div className="admin-grid-2">
        <div>
          <Panel title="Actions">
            <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              {nextSteps.map((s) => {
                const [label, Icon] = ACTION_LABEL[s];
                return (
                  <button key={s} type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => run(s, () => (s === 'DELIVERED' && shipment ? adminService.deliverAdminShipment(shipment._id, {}) : setStatus(s)), `Order ${label.toLowerCase().replace('mark ', 'marked ')}`)}>
                    {busy === s ? <span className="spinner" aria-hidden="true" /> : <Icon size={16} />} {label}
                  </button>
                );
              })}
              {canShip && !shipment && (
                <button type="button" className="btn btn-primary" onClick={() => setShipOpen(true)} disabled={Boolean(busy)}>
                  <Truck size={16} /> Create shipment
                </button>
              )}
              {shipment && ['PENDING', 'PACKED'].includes(shipment.shipmentStatus) && order.orderStatus !== 'CANCELLED' && (
                <button type="button" className="btn btn-primary" onClick={() => run('dispatch', () => adminService.dispatchAdminShipment(shipment._id, {}), 'Shipment dispatched')} disabled={Boolean(busy)}>
                  {busy === 'dispatch' ? <span className="spinner" aria-hidden="true" /> : <Truck size={16} />} Mark dispatched
                </button>
              )}
              {!isOnline && order.paymentStatus === 'PENDING' && order.orderStatus !== 'CANCELLED' && (
                <button type="button" className="btn" onClick={() => setConfirm({ kind: 'cash' })} disabled={Boolean(busy)}>
                  <Banknote size={16} /> Cash collected
                </button>
              )}
              {order.paymentStatus === 'REFUND_PENDING' && (
                <button type="button" className="btn" onClick={() => setConfirm({ kind: 'refunded' })} disabled={Boolean(busy)}>
                  <RotateCcw size={16} /> Mark refunded
                </button>
              )}
              {['PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED'].includes(order.orderStatus) && (
                <button type="button" className="btn" onClick={downloadInvoice} disabled={Boolean(busy)}>
                  {busy === 'invoice' ? <span className="spinner" aria-hidden="true" /> : <FileDown size={16} />} Invoice
                </button>
              )}
              {CANCELLABLE.includes(order.orderStatus) && (
                <button type="button" className="btn btn-danger-outline" onClick={() => setConfirm({ kind: 'cancel' })} disabled={Boolean(busy)}>
                  <XCircle size={16} /> Cancel order
                </button>
              )}
              {!nextSteps.length && !canShip && !CANCELLABLE.includes(order.orderStatus) && order.paymentStatus !== 'REFUND_PENDING' && (
                <p className="muted text-sm">No further actions for this order.</p>
              )}
            </div>
            {order.cancelReason && (
              <p className="text-sm muted" style={{ marginTop: 'var(--space-3)' }}>
                {order.orderStatus === 'CANCELLED' ? `Cancelled by ${(order.cancelledBy || 'unknown').toLowerCase()}` : 'Note'}: {order.cancelReason}
              </p>
            )}
          </Panel>

          <Panel title="Items" padded={false}>
            <ul className="order-items">
              {order.items.map((i) => (
                <li key={i.product}>
                  <img src={i.thumbnail || '/images/placeholder.svg'} alt="" width="64" height="64" loading="lazy" />
                  <div style={{ minWidth: 0 }}>
                    <p className="order-item-name">{i.name}</p>
                    <p className="text-sm muted">
                      {i.sku && `${i.sku} · `}
                      {formatINR(i.sellingPrice)} × {i.quantity}
                    </p>
                  </div>
                  <strong className="nowrap">{formatINR(i.subtotal)}</strong>
                </li>
              ))}
            </ul>
            <div className="card-body" style={{ borderTop: '1px solid var(--color-border)' }}>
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
            </div>
          </Panel>

          {shipment && (
            <Panel
              title="Shipment"
              actions={
                shipment.trackingUrl && (
                  <a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
                    Tracking <ExternalLink size={14} />
                  </a>
                )
              }
            >
              <dl className="kv">
                <dt>Shipment</dt>
                <dd>{shipment.shipmentNumber}</dd>
                <dt>Status</dt>
                <dd>{String(shipment.shipmentStatus).replace(/_/g, ' ').toLowerCase()}</dd>
                <dt>Courier</dt>
                <dd>{shipment.carrier || '—'}</dd>
                <dt>AWB</dt>
                <dd>{shipment.awbNumber || '—'}</dd>
                {shipment.estimatedDeliveryAt && (
                  <>
                    <dt>Expected</dt>
                    <dd>{formatDateTime(shipment.estimatedDeliveryAt)}</dd>
                  </>
                )}
              </dl>
              {shipment.trackingEvents?.length > 0 && (
                <ul className="tracking-events" style={{ marginTop: 'var(--space-4)' }}>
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
            </Panel>
          )}
        </div>

        <div>
          <Panel title="Customer">
            <dl className="kv">
              <dt>Name</dt>
              <dd>{order.user ? `${order.user.firstName} ${order.user.lastName}` : order.shippingAddress.fullName}</dd>
              {order.user?.email && (
                <>
                  <dt>Email</dt>
                  <dd>
                    <a className="link" href={`mailto:${order.user.email}`}>
                      {order.user.email}
                    </a>
                  </dd>
                </>
              )}
              <dt>Phone</dt>
              <dd>
                <a className="link" href={`tel:${order.shippingAddress.phone}`}>
                  {order.shippingAddress.phone}
                </a>
              </dd>
            </dl>
            {order.user?._id && (
              <Link to={`/admin/customers/${order.user._id}`} className="link text-sm" style={{ display: 'inline-block', marginTop: 'var(--space-3)' }}>
                View customer
              </Link>
            )}
          </Panel>
          <Panel title="Delivery address">
            <p className="text-sm">
              <strong>{order.shippingAddress.fullName}</strong>
              <br />
              {formatAddress(order.shippingAddress)}
            </p>
          </Panel>
          <Panel title="Payment">
            <dl className="kv">
              <dt>Method</dt>
              <dd>{isOnline ? 'Online (Razorpay)' : 'Cash on delivery'}</dd>
              <dt>Status</dt>
              <dd>
                <StatusBadge status={order.paymentStatus} kind="payment" />
              </dd>
              {payment?.providerOrderId && isOnline && (
                <>
                  <dt>Razorpay order</dt>
                  <dd className="text-xs">{payment.providerOrderId}</dd>
                </>
              )}
              {payment?.providerPaymentId && (
                <>
                  <dt>Payment ID</dt>
                  <dd className="text-xs">{payment.providerPaymentId}</dd>
                </>
              )}
              {payment?.paidAt && (
                <>
                  <dt>Paid</dt>
                  <dd>{formatDateTime(payment.paidAt)}</dd>
                </>
              )}
              {payment?.failureReason && (
                <>
                  <dt>Last failure</dt>
                  <dd>{payment.failureReason}</dd>
                </>
              )}
            </dl>
          </Panel>
        </div>
      </div>

      <Modal open={shipOpen} onClose={() => setShipOpen(false)} title="Create shipment" size="lg">
        <ShipmentForm busy={busy === 'ship'} submitLabel="Create shipment" onSubmit={(f) => run('ship', () => adminService.createAdminShipment(order.orderNumber, f), 'Shipment created')} />
      </Modal>

      <ConfirmDialog
        open={confirm?.kind === 'cancel'}
        title={`Cancel order #${order.orderNumber}?`}
        message={
          order.paymentStatus === 'PAID'
            ? 'Stock will be restored, any coupon released, and the order flagged for a refund. Issue the refund in Razorpay afterwards.'
            : 'Stock will be restored and any coupon released. The customer is notified.'
        }
        confirmLabel="Cancel order"
        tone="danger"
        busy={busy === 'cancel'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run('cancel', () => setStatus('CANCELLED', { reason: cancelReason.trim() || undefined }), 'Order cancelled')}
      >
        <Field label="Reason for the customer" hint="Shown on their order page">
          <textarea className="textarea" style={{ minHeight: 80 }} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} maxLength={500} />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm?.kind === 'cash'}
        title="Mark cash as collected?"
        message={`Confirms you received ${formatINR(order.grandTotal)} in cash for this order.`}
        confirmLabel="Cash collected"
        busy={busy === 'cash'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run('cash', () => setPayment('PAID'), 'Payment marked as collected')}
      />
      <ConfirmDialog
        open={confirm?.kind === 'refunded'}
        title="Mark as refunded?"
        message="Only do this after the refund has been issued in the Razorpay dashboard. The customer will be notified."
        confirmLabel="Mark refunded"
        busy={busy === 'refunded'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run('refunded', () => setPayment('REFUNDED'), 'Marked as refunded')}
      />
      {toastNode}
    </>
  );
};

export default AdminOrderDetail;
