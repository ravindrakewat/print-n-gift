import React from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Trash2, ArrowRight, Palette, BadgeIndianRupee, Clock } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { EmptyState, Price, QuantityStepper } from '../components/ui';
import { formatINR } from '../utils/format';
import { handleImageError } from '../utils/imageUtils';
import { t } from '../i18n';

/**
 * The "quote list": products the customer wants priced together. Nothing is bought here;
 * the list is sent as one enquiry and our team follows up with a design and quote.
 */
const Cart = () => {
  usePageTitle('Your quote list');
  const { cartItems, cartCount, cartSubtotal, updateQuantity, removeFromCart, loading } = useCart();
  const settings = useStoreSettings();

  if (!cartItems.length) {
    return (
      <div className="container page">
        <Breadcrumbs items={[{ label: 'Quote list' }]} />
        <EmptyState
          icon={ClipboardList}
          title={t("Your quote list is empty")}
          message="Add the products you’d like personalised, then send them to us in one enquiry. Or describe your idea directly."
          action={
            <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              <Link to="/shop" className="btn btn-primary btn-lg">
                {t("Browse products")}
              </Link>
              <Link to="/enquiry" className="btn btn-lg">
                {t("Describe a custom order")}
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const hours = settings.enquiryResponseHours || 24;

  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'Quote list' }]} />
      <header className="page-hero" style={{ paddingBottom: 'var(--space-6)' }}>
        <h1>
          Your quote list{' '}
          <span className="muted" style={{ fontSize: '0.6em', fontFamily: 'var(--font-body)' }}>
            ({cartItems.length} {cartItems.length === 1 ? 'product' : 'products'})
          </span>
        </h1>
        <p className="lead">{t("Set rough quantities here — you can add text, photos and exact quantities on the next step.")}</p>
      </header>

      <div className="cart-layout">
        <section aria-label={t("Products in your quote list")}>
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
                      <Price price={item.price} mrp={item.mrp} size="sm" from />
                    </div>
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
                      <Trash2 size={15} /> {t("Remove")}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Link to="/shop" className="link" style={{ display: 'inline-block', marginTop: 'var(--space-4)' }}>
            {t("← Add more products")}
          </Link>
        </section>

        <aside className="card summary" aria-label={t("Quote summary")}>
          <h2 className="card-title">{t("Ready for a quote?")}</h2>
          <dl className="summary-rows">
            <div>
              <dt>{t("Products")}</dt>
              <dd>{cartItems.length}</dd>
            </div>
            <div>
              <dt>{t("Total pieces")}</dt>
              <dd>{cartCount}</dd>
            </div>
            <div className="summary-total">
              <dt>{t("Listed price estimate")}</dt>
              <dd>{formatINR(cartSubtotal)}</dd>
            </div>
          </dl>
          <p className="text-xs muted">{t("The final price depends on your design, quantity and delivery location. Bulk orders get better rates.")}</p>
          <Link to="/enquiry?from=cart" className="btn btn-primary btn-lg btn-block">
            Request a quote <ArrowRight size={18} />
          </Link>
          <ul className="quote-perks">
            <li>
              <Clock size={15} aria-hidden="true" /> We reply within {hours} hours
            </li>
            <li>
              <Palette size={15} aria-hidden="true" /> {t("Free design mock-up")}
            </li>
            <li>
              <BadgeIndianRupee size={15} aria-hidden="true" /> {t("No payment until you approve")}
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
};

export default Cart;
