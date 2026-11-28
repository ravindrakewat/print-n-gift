import React, { forwardRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Zap, Truck, Clock, ShieldCheck } from 'lucide-react';
import { Price, Rating, QuantityStepper } from '../../ui';
import { formatINR } from '../../../utils/format';

/**
 * Title, price, availability and purchase controls. `ref` points at the purchase buttons so
 * the page can show a sticky bar once they scroll out of view.
 */
const BuyBox = forwardRef(({ product, settings, liked, onToggleWishlist, onAdd, onBuyNow, busy }, actionsRef) => {
  const [quantity, setQuantity] = useState(1);
  const soldOut = product.stockStatus === 'OUT_OF_STOCK';
  const lowStock = product.stockStatus === 'LOW_STOCK';
  const maxQty = product.trackInventory === false ? 99 : Math.max(1, Math.min(99, product.stockQuantity || 1));
  const dispatch = settings.estimatedDispatchDays;

  return (
    <div className="pdp-buybox">
      <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        {product.category?.name && (
          <Link to={`/category/${product.category.slug}`} className="eyebrow">
            {product.category.name}
          </Link>
        )}
      </div>

      <h1 className="pdp-title">{product.name}</h1>

      <a href="#reviews" className="pdp-rating-link">
        <Rating value={product.averageRating} count={product.reviewCount} />
      </a>

      <div className="pdp-price">
        <Price price={product.sellingPrice} mrp={product.mrp} size="lg" />
        <p className="text-xs muted">Inclusive of all taxes</p>
      </div>

      {product.shortDescription && <p className="pdp-lede">{product.shortDescription}</p>}

      <p className={`pdp-stock ${soldOut ? 'is-out' : lowStock ? 'is-low' : ''}`} role="status">
        <span className="dot" aria-hidden="true" />
        {soldOut ? 'Currently sold out' : lowStock ? `Only ${product.stockQuantity} left — order soon` : 'Available to order'}
      </p>

      <div className="pdp-actions" ref={actionsRef}>
        <QuantityStepper value={quantity} onChange={setQuantity} max={maxQty} disabled={soldOut} />
        <button type="button" className="btn btn-primary btn-lg pdp-add" onClick={() => onAdd(quantity)} disabled={soldOut || busy}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <ShoppingBag size={18} />}
          {soldOut ? 'Sold out' : 'Add to cart'}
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
      {!soldOut && (
        <button type="button" className="btn btn-gold btn-lg btn-block" onClick={() => onBuyNow(quantity)} disabled={busy}>
          <Zap size={18} /> Buy now
        </button>
      )}

      <ul className="pdp-perks">
        <li>
          <Truck size={18} aria-hidden="true" />
          <span>
            <strong>Free delivery</strong> on orders above {formatINR(settings.freeShippingThreshold)}
          </span>
        </li>
        <li>
          <Clock size={18} aria-hidden="true" />
          <span>
            <strong>Made to order</strong>
            {Number.isFinite(dispatch) ? `, dispatched within ${dispatch <= 1 ? '24 hours' : `${dispatch} days`}` : ''}
          </span>
        </li>
        {settings.codAvailable && (
          <li>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>
              <strong>Secure payment</strong> — UPI, cards, net banking or cash on delivery
            </span>
          </li>
        )}
      </ul>
    </div>
  );
});

BuyBox.displayName = 'BuyBox';
export default BuyBox;
