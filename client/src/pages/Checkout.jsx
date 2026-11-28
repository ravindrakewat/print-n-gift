import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Tag, X, CreditCard, Banknote, ShieldCheck, AlertCircle, Check } from 'lucide-react';
import userService from '../services/userService';
import orderService from '../services/orderService';
import paymentService from '../services/paymentService';
import couponService from '../services/couponService';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import AddressForm, { formatAddress } from '../components/account/AddressForm';
import { Modal, Skeleton, Field } from '../components/ui';
import { errorMessage, formatINR } from '../utils/format';
import { newCheckoutKey, openRazorpayCheckout } from '../utils/razorpayCheckout';

const Step = ({ n, title, children, action }) => (
  <section className="card checkout-step" aria-labelledby={`step-${n}`}>
    <div className="card-header">
      <h2 id={`step-${n}`} className="row" style={{ gap: 10, fontSize: 'var(--text-xl)' }}>
        <span className="step-num" aria-hidden="true">
          {n}
        </span>
        {title}
      </h2>
      {action}
    </div>
    <div className="card-body">{children}</div>
  </section>
);

const Checkout = () => {
  usePageTitle('Checkout');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { cartItems, clearCart, cartReady } = useCart();

  const [addresses, setAddresses] = useState(null);
  const [addressId, setAddressId] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('ONLINE');

  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);

  const [placing, setPlacing] = useState(false);
  const placingRef = useRef(false);
  const [placeError, setPlaceError] = useState('');

  const loadAddresses = useCallback(async (selectId) => {
    try {
      const res = await userService.getAddresses();
      const list = Array.isArray(res.data) ? res.data : [];
      setAddresses(list);
      const pick = list.find((a) => a._id === selectId) || list.find((a) => a.isDefault) || list[0];
      setAddressId(pick?._id || '');
    } catch (err) {
      setAddresses([]);
      setPreviewError(errorMessage(err, 'Could not load your addresses.'));
    }
  }, []);

  // Wait until the cart has loaded from the server before deciding it is empty;
  // otherwise opening /checkout directly would always bounce back to the cart.
  useEffect(() => {
    if (!cartReady) return;
    if (!cartItems.length && !placingRef.current) navigate('/cart', { replace: true });
  }, [cartReady, cartItems.length, navigate]);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  // Server-side price check: the server recalculates everything from current prices, stock,
  // pincode and coupon. Its errors (stock, serviceability) are shown, not swallowed.
  useEffect(() => {
    if (!addressId) {
      setPreview(null);
      return;
    }
    let active = true;
    setPreviewLoading(true);
    setPreviewError('');
    orderService
      .checkoutPreview(addressId, coupon?.code || null)
      .then((res) => active && setPreview(res.data))
      .catch((err) => {
        if (!active) return;
        setPreview(null);
        setPreviewError(errorMessage(err, 'We could not price your order.'));
      })
      .finally(() => active && setPreviewLoading(false));
    return () => {
      active = false;
    };
  }, [addressId, coupon]);

  const applyCoupon = async (e) => {
    e.preventDefault();
    const code = couponInput.trim();
    if (!code) return;
    setCouponBusy(true);
    setCouponError('');
    try {
      const res = await couponService.validateCoupon(code, cartItems.map((i) => ({ product: i.product, quantity: i.quantity })));
      setCoupon(res.data);
    } catch (err) {
      setCoupon(null);
      setCouponError(errorMessage(err, 'That code is not valid.'));
    } finally {
      setCouponBusy(false);
    }
  };

  const removeCoupon = () => {
    setCoupon(null);
    setCouponInput('');
    setCouponError('');
  };

  // One idempotency key per checkout attempt. Repeated clicks with the same details reuse the
  // order the server already created instead of creating a duplicate.
  const keyRef = useRef({ signature: '', key: '' });
  const checkoutKey = () => {
    const signature = JSON.stringify([addressId, paymentMethod, coupon?.code || '', cartItems.map((i) => [i.product, i.quantity])]);
    if (keyRef.current.signature !== signature) keyRef.current = { signature, key: newCheckoutKey() };
    return keyRef.current.key;
  };

  const placeOrder = async () => {
    if (placing || !addressId || !preview) return;
    setPlacing(true);
    placingRef.current = true;
    setPlaceError('');
    try {
      const idempotencyKey = checkoutKey();
      if (paymentMethod === 'ONLINE') {
        const session = (await paymentService.createRazorpayOrder(addressId, coupon?.code, idempotencyKey)).data;
        const result = await openRazorpayCheckout(session, user);
        if (result.status === 'paid') {
          keyRef.current = { signature: '', key: '' };
          clearCart({ silent: true });
          navigate(`/order-success/${session.orderNumber}`, { replace: true });
        } else if (result.status === 'failed') {
          navigate(`/payment-failed?order=${encodeURIComponent(result.orderNumber || session.orderNumber)}`, { state: { message: result.message } });
        }
        // 'dismissed': stay here; paying again reopens the same order.
      } else {
        const res = await orderService.createOrder({ addressId, paymentMethod: 'COD', couponCode: coupon?.code, idempotencyKey });
        keyRef.current = { signature: '', key: '' };
        clearCart({ silent: true });
        navigate(`/order-success/${res.data.orderNumber}`, { replace: true });
      }
    } catch (err) {
      const completed = err.response?.status === 409 && err.response?.data?.data?.orderNumber;
      if (completed) {
        clearCart({ silent: true });
        navigate(`/orders/${completed}`, { replace: true });
        return;
      }
      setPlaceError(errorMessage(err, 'We could not place your order. Please try again.'));
    } finally {
      setPlacing(false);
      placingRef.current = false;
    }
  };

  const codBlocked = paymentMethod === 'COD' && preview && preview.codAvailable === false;
  const canPlace = Boolean(addressId && preview && !previewLoading && !codBlocked && !placing);

  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'Cart', link: '/cart' }, { label: 'Checkout' }]} />
      <header className="page-hero" style={{ paddingBottom: 'var(--space-6)' }}>
        <h1>Checkout</h1>
      </header>

      <div className="cart-layout">
        <div className="stack" style={{ '--stack': 'var(--space-5)' }}>
          <Step
            n={1}
            title="Delivery address"
            action={
              addresses?.length > 0 && (
                <button type="button" className="btn btn-sm" onClick={() => setAddOpen(true)}>
                  <Plus size={15} /> Add new
                </button>
              )
            }
          >
            {addresses === null ? (
              <div className="stack">
                <Skeleton height={72} radius="var(--radius-md)" />
                <Skeleton height={72} radius="var(--radius-md)" />
              </div>
            ) : addresses.length === 0 ? (
              <AddressForm
                submitLabel="Save and continue"
                onSubmit={async (values) => {
                  try {
                    const res = await userService.createAddress(values);
                    await loadAddresses(res.data?._id);
                  } catch (err) {
                    throw new Error(errorMessage(err));
                  }
                }}
              />
            ) : (
              <fieldset className="choice-list">
                <legend className="sr-only">Choose a delivery address</legend>
                {addresses.map((a) => (
                  <label key={a._id} className="choice">
                    <input type="radio" name="address" value={a._id} checked={addressId === a._id} onChange={() => setAddressId(a._id)} />
                    <span className="choice-body">
                      <strong className="row" style={{ gap: 8 }}>
                        {a.fullName} {a.isDefault && <span className="badge badge-gold">Default</span>}
                      </strong>
                      <span className="text-sm muted">{formatAddress(a)}</span>
                      <span className="text-sm muted">Phone: {a.phone}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
          </Step>

          <Step n={2} title="Payment">
            <fieldset className="choice-list">
              <legend className="sr-only">Choose a payment method</legend>
              <label className="choice">
                <input type="radio" name="payment" value="ONLINE" checked={paymentMethod === 'ONLINE'} onChange={() => setPaymentMethod('ONLINE')} />
                <span className="choice-body">
                  <strong className="row" style={{ gap: 8 }}>
                    <CreditCard size={18} aria-hidden="true" /> Pay online
                  </strong>
                  <span className="text-sm muted">UPI, cards, net banking and wallets via Razorpay</span>
                </span>
              </label>
              <label className={`choice ${preview?.codAvailable === false ? 'is-disabled' : ''}`}>
                <input
                  type="radio"
                  name="payment"
                  value="COD"
                  checked={paymentMethod === 'COD'}
                  onChange={() => setPaymentMethod('COD')}
                  disabled={preview?.codAvailable === false}
                />
                <span className="choice-body">
                  <strong className="row" style={{ gap: 8 }}>
                    <Banknote size={18} aria-hidden="true" /> Cash on delivery
                  </strong>
                  <span className="text-sm muted">
                    {preview?.codAvailable === false ? 'Not available for this pincode' : 'Pay when your order arrives'}
                  </span>
                </span>
              </label>
            </fieldset>
          </Step>
        </div>

        <aside className="card summary" aria-label="Order summary">
          <h2 className="card-title">Order summary</h2>

          <ul className="summary-items">
            {cartItems.map((i) => (
              <li key={i.product}>
                <img src={i.image} alt="" width="48" height="48" loading="lazy" />
                <span className="truncate">
                  {i.name} <span className="muted">× {i.quantity}</span>
                </span>
                <span className="nowrap">{formatINR(i.price * i.quantity)}</span>
              </li>
            ))}
          </ul>

          {coupon ? (
            <div className="coupon-applied">
              <span className="row" style={{ gap: 8 }}>
                <Check size={16} aria-hidden="true" />
                <span>
                  <strong>{coupon.code}</strong> applied
                </span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={removeCoupon} aria-label={`Remove coupon ${coupon.code}`}>
                <X size={16} />
              </button>
            </div>
          ) : (
            <form className="coupon-form" onSubmit={applyCoupon}>
              <Field label="Coupon code" error={couponError}>
                <div className="row" style={{ gap: 8 }}>
                  <input className="input input-sm" value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} placeholder="Enter code" autoCapitalize="characters" />
                  <button type="submit" className="btn btn-sm" disabled={couponBusy || !couponInput.trim()}>
                    {couponBusy ? <span className="spinner" aria-hidden="true" /> : <Tag size={14} />} Apply
                  </button>
                </div>
              </Field>
            </form>
          )}

          {previewError && (
            <div className="alert alert-danger" role="alert">
              <AlertCircle size={18} />
              <span>{previewError}</span>
            </div>
          )}

          {previewLoading && !preview ? (
            <div className="stack">
              <Skeleton height={14} />
              <Skeleton height={14} />
              <Skeleton height={22} />
            </div>
          ) : preview ? (
            <dl className="summary-rows" aria-busy={previewLoading}>
              <div>
                <dt>Subtotal</dt>
                <dd>{formatINR(preview.subtotal)}</dd>
              </div>
              {preview.discount > 0 && (
                <div className="summary-discount">
                  <dt>Discount</dt>
                  <dd>−{formatINR(preview.discount)}</dd>
                </div>
              )}
              <div>
                <dt>Delivery</dt>
                <dd>{preview.shippingCharge === 0 ? <span className="price-off">Free</span> : formatINR(preview.shippingCharge)}</dd>
              </div>
              {preview.tax > 0 && (
                <div>
                  <dt>Tax</dt>
                  <dd>{formatINR(preview.tax)}</dd>
                </div>
              )}
              <div className="summary-total">
                <dt>Total</dt>
                <dd>{formatINR(preview.grandTotal)}</dd>
              </div>
            </dl>
          ) : !previewError && !addressId ? (
            <p className="text-sm muted">Add a delivery address to see your total.</p>
          ) : null}

          {preview?.estimatedDeliveryDays && (
            <p className="text-xs muted">
              Estimated delivery in {preview.estimatedDeliveryDays} day{preview.estimatedDeliveryDays === 1 ? '' : 's'} after dispatch.
            </p>
          )}

          {placeError && (
            <div className="alert alert-danger" role="alert">
              <AlertCircle size={18} />
              <span>{placeError}</span>
            </div>
          )}

          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={placeOrder} disabled={!canPlace} aria-busy={placing}>
            {placing && <span className="spinner" aria-hidden="true" />}
            {placing
              ? paymentMethod === 'ONLINE'
                ? 'Opening payment…'
                : 'Placing order…'
              : preview
                ? paymentMethod === 'ONLINE'
                  ? `Pay ${formatINR(preview.grandTotal)}`
                  : `Place order · ${formatINR(preview.grandTotal)}`
                : 'Place order'}
          </button>
          <p className="row text-xs muted" style={{ justifyContent: 'center' }}>
            <ShieldCheck size={14} aria-hidden="true" /> Prices are confirmed by our server before you pay
          </p>
          <Link to="/cart" className="link text-sm" style={{ justifySelf: 'center' }}>
            Edit cart
          </Link>
        </aside>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="New delivery address" size="lg">
        <AddressForm
          onCancel={() => setAddOpen(false)}
          onSubmit={async (values) => {
            try {
              const res = await userService.createAddress(values);
              await loadAddresses(res.data?._id);
              setAddOpen(false);
            } catch (err) {
              throw new Error(errorMessage(err));
            }
          }}
        />
      </Modal>
      <span className="sr-only" aria-live="polite">
        {previewLoading ? 'Updating total' : ''}
      </span>
    </div>
  );
};

export default Checkout;
