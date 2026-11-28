import React from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, Trash2, ArrowRight, Truck, ShieldCheck } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { EmptyState, Price, QuantityStepper } from '../components/ui';
import { formatINR } from '../utils/format';
import { handleImageError } from '../utils/imageUtils';

const Cart = () => {
  usePageTitle('Your cart');
  const { cartItems, cartCount, cartSubtotal, updateQuantity, removeFromCart, loading } = useCart();
  const settings = useStoreSettings();

  if (!cartItems.length) {
    return (
      <div className="container page">
        <Breadcrumbs items={[{ label: 'Cart' }]} />
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          message="Find something sweet for your next celebration."
          action={
            <Link to="/shop" className="btn btn-primary btn-lg">
              Browse gifts
            </Link>
          }
        />
      </div>
    );
  }

  const threshold = settings.freeShippingThreshold;
  const remaining = Math.max(0, threshold - cartSubtotal);
  const estimatedShipping = remaining === 0 ? 0 : settings.defaultShippingCharge;
  const progress = threshold > 0 ? Math.min(100, Math.round((cartSubtotal / threshold) * 100)) : 100;
  const unavailable = cartItems.some((i) => i.stockStatus === 'OUT_OF_STOCK');

  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'Cart' }]} />
      <header className="page-hero" style={{ paddingBottom: 'var(--space-6)' }}>
        <h1>
          Your cart <span className="muted" style={{ fontSize: '0.6em', fontFamily: 'var(--font-body)' }}>({cartCount} {cartCount === 1 ? 'item' : 'items'})</span>
        </h1>
      </header>

      <div className="cart-layout">
        <section aria-label="Cart items">
          <div className="card free-ship">
            <p className="row" style={{ gap: 10 }}>
              <Truck size={18} aria-hidden="true" style={{ color: 'var(--accent-600)' }} />
              {remaining > 0 ? (
                <span>
                  Add <strong>{formatINR(remaining)}</strong> more for free delivery.
                </span>
              ) : (
                <span>
                  <strong>You’ve unlocked free delivery.</strong>
                </span>
              )}
            </p>
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Progress to free delivery">
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>

          <ul className="cart-list">
            {cartItems.map((item) => (
              <li key={item.product} className="cart-item">
                <Link to={`/product/${item.slug}`} className="cart-item-img" tabIndex={-1} aria-hidden="true">
                  <img src={item.image} alt="" width="120" height="120" loading="lazy" onError={handleImageError(item)} />
                </Link>
                <div className="cart-item-body">
                  <div className="row-between" style={{ alignItems: 'flex-start' }}>
                    <div>
                      <h2 className="cart-item-name">
                        <Link to={`/product/${item.slug}`}>{item.name}</Link>
                      </h2>
                      <Price price={item.price} mrp={item.mrp} size="sm" />
                      {item.stockStatus === 'OUT_OF_STOCK' && <p className="field-error">Sold out — remove to continue</p>}
                    </div>
                    <strong className="cart-item-total">{formatINR(item.price * item.quantity)}</strong>
                  </div>
                  <div className="row-between">
                    <QuantityStepper
                      size="sm"
                      value={item.quantity}
                      disabled={loading}
                      onChange={(q) => updateQuantity(item.product, q)}
                      label={`Quantity of ${item.name}`}
                    />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeFromCart(item.product)} disabled={loading}>
                      <Trash2 size={15} /> Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Link to="/shop" className="link" style={{ display: 'inline-block', marginTop: 'var(--space-4)' }}>
            ← Continue shopping
          </Link>
        </section>

        <aside className="card summary" aria-label="Order summary">
          <h2 className="card-title">Order summary</h2>
          <dl className="summary-rows">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatINR(cartSubtotal)}</dd>
            </div>
            <div>
              <dt>Delivery (estimated)</dt>
              <dd>{estimatedShipping === 0 ? <span className="price-off">Free</span> : formatINR(estimatedShipping)}</dd>
            </div>
            <div className="summary-total">
              <dt>Estimated total</dt>
              <dd>{formatINR(cartSubtotal + estimatedShipping)}</dd>
            </div>
          </dl>
          <p className="text-xs muted">Coupons and the exact delivery charge for your pincode are applied at checkout.</p>
          {unavailable ? (
            <button type="button" className="btn btn-primary btn-lg btn-block" disabled>
              Remove sold-out items to continue
            </button>
          ) : (
            <Link to="/checkout" className="btn btn-primary btn-lg btn-block">
              Checkout <ArrowRight size={18} />
            </Link>
          )}
          <p className="row text-xs muted" style={{ justifyContent: 'center' }}>
            <ShieldCheck size={14} aria-hidden="true" /> Secure checkout
          </p>
        </aside>
      </div>
    </div>
  );
};

export default Cart;
