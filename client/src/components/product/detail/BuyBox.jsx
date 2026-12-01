import React, { forwardRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ClipboardList, Send, BadgeIndianRupee, Users, Clock, Sparkles, ArrowRight } from 'lucide-react';
import { Price, Rating, QuantityStepper } from '../../ui';
import { WhatsAppIcon } from '../../common/WhatsAppButton';
import { whatsappLink, productEnquiryMessage } from '../../../utils/enquiry';
import { trackContact } from '../../../utils/tracking';
import { t } from '../../../i18n';

/**
 * Title, starting price and the enquiry actions. Products are made to order after the design
 * and price are agreed, so the main action is "Customise & get a quote" rather than checkout.
 * `ref` points at the action buttons so the page can show a sticky bar once they scroll away.
 */
const BuyBox = forwardRef(({ product, settings, liked, onToggleWishlist, onAdd, onQuickQuote, busy }, actionsRef) => {
  const [quantity, setQuantity] = useState(1);
  const unavailable = product.stockStatus === 'OUT_OF_STOCK';
  const hours = settings.enquiryResponseHours || 24;
  const wa = whatsappLink(settings.whatsappNumber, productEnquiryMessage(product, quantity));

  return (
    <div className="pdp-buybox">
      <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        {product.category?.name && (
          <Link to={`/category/${product.category.slug}`} className="eyebrow">
            {product.category.name}
          </Link>
        )}
      </div>

      <h1 className="pdp-title">{t(product.name)}</h1>

      <a href="#reviews" className="pdp-rating-link">
        <Rating value={product.averageRating} count={product.reviewCount} />
      </a>

      <div className="pdp-price">
        <Price price={product.sellingPrice} mrp={product.mrp} size="lg" from unit={product.priceUnit} />
        <p className="text-xs muted">{t("Final price depends on your design and quantity. Better rates for bulk orders.")}</p>
      </div>

      {product.shortDescription && <p className="pdp-lede">{product.shortDescription}</p>}

      {unavailable && (
        <p className="pdp-stock is-low" role="status">
          <span className="dot" aria-hidden="true" />
          {t("Currently unavailable — send an enquiry and we’ll suggest the closest option.")}
        </p>
      )}

      <div className="pdp-actions" ref={actionsRef}>
        <QuantityStepper value={quantity} onChange={setQuantity} max={100000} label={t("Quantity you need")} />
        <button type="button" className="btn btn-primary btn-lg pdp-add" onClick={() => onQuickQuote(quantity)}>
          <Send size={18} /> {t("Get a free quote")}
        </button>
        <button
          type="button"
          className="btn btn-icon btn-lg"
          onClick={onToggleWishlist}
          aria-pressed={liked}
          aria-label={liked ? 'Remove from wishlist' : 'Save to wishlist'}
          style={liked ? { color: 'var(--color-danger)' } : undefined}
        >
          <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="pdp-secondary-actions">
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-lg btn-whatsapp" onClick={() => trackContact('whatsapp')}>
            <WhatsAppIcon size={18} /> {t("Chat on WhatsApp")}
          </a>
        )}
        <button type="button" className="btn btn-lg" onClick={() => onAdd(quantity)} disabled={busy}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <ClipboardList size={18} />}
          {t("Add to quote list")}
        </button>
      </div>
      <p className="text-xs muted pdp-detail-link">
        {t('Have photos or a logo?')}{' '}
        <Link to={`/enquiry?product=${encodeURIComponent(product.slug)}&qty=${quantity}`} className="link">
          {t('Send full details')} <ArrowRight size={12} style={{ display: 'inline', verticalAlign: '-1px' }} />
        </Link>
      </p>

      <ul className="pdp-perks">
        <li>
          <Clock size={18} aria-hidden="true" />
          <span>
            <strong>{t('Reply in {hours} hours', { hours })}</strong> {t('— on WhatsApp, phone or email')}
          </span>
        </li>
        <li>
          <Sparkles size={18} aria-hidden="true" />
          <span>
            <strong>{t("Free design mock-up")}</strong> {t('before anything is printed')}
          </span>
        </li>
        <li>
          <BadgeIndianRupee size={18} aria-hidden="true" />
          <span>
            <strong>{t("Pay only after you approve")}</strong> {t('the design and final price')}
          </span>
        </li>
        <li>
          <Users size={18} aria-hidden="true" />
          <span>
            <strong>{t("Bulk & corporate orders")}</strong> welcome
          </span>
        </li>
      </ul>
    </div>
  );
});

BuyBox.displayName = 'BuyBox';
export default BuyBox;
