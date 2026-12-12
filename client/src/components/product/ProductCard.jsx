import React, { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ClipboardList, Check } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { getProductImage, getProductAltImage, handleImageError } from '../../utils/imageUtils';
import { discountPercent } from '../../utils/format';
import { Price, Rating } from '../ui';
import { t, useT } from '../../i18n';

// The second photo only appears on mouse hover. Phones and tablets cannot hover, so the
// image is not rendered there at all (an invisible <img> is still downloaded).
const CAN_HOVER = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches);

/**
 * Product tile used across listings. The whole card links to the product; the wishlist
 * and add-to-quote-list buttons sit above that link so they remain separately clickable.
 */
const ProductCard = ({ product, priority = false }) => {
  useT(); // memoised card: re-render when the language changes
  const { addToCart } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  if (!product) return null;

  const id = product._id || product.id;
  const price = Number(product.sellingPrice ?? product.price ?? 0) || 0;
  const mrp = Number(product.mrp ?? product.originalPrice ?? 0);
  const off = discountPercent(price, mrp);
  const liked = isInWishlist(id);
  const image = getProductImage(product);
  const altImage = CAN_HOVER ? getProductAltImage(product) : null;
  const soldOut = product.stockStatus === 'OUT_OF_STOCK';
  const lowStock = product.stockStatus === 'LOW_STOCK';
  const href = `/product/${product.slug}`;

  const handleAdd = async () => {
    if (soldOut || adding) return;
    setAdding(true);
    try {
      await addToCart(product, 1);
      setAdded(true);
      setTimeout(() => setAdded(false), 1600);
    } finally {
      setAdding(false);
    }
  };

  return (
    <article className={`pcard ${soldOut ? 'is-soldout' : ''}`}>
      <div className="pcard-media">
        <img
          className="main-img"
          src={image}
          alt=""
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchpriority={priority ? 'high' : undefined}
          width="600"
          height="600"
          onError={handleImageError(product)}
        />
        {altImage && <img className="alt-img" src={altImage} alt="" loading="lazy" decoding="async" width="600" height="600" onError={(e) => e.currentTarget.remove()} />}
        <div className="pcard-badges">
          {off >= 5 && <span className="badge pcard-off">{t('{off}% off', { off })}</span>}
          {product.isFeatured && <span className="badge badge-gold">{t("Bestseller")}</span>}
          {lowStock && <span className="badge badge-warning">{t("Only a few left")}</span>}
        </div>
        {soldOut && <div className="pcard-soldout">{t("Currently unavailable")}</div>}
      </div>

      <button
        type="button"
        className="pcard-wish"
        onClick={() => toggleWishlist(product)}
        aria-pressed={liked}
        aria-label={liked ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
      >
        <Heart size={18} fill={liked ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>

      <div className="pcard-body">
        {product.category?.name && <span className="pcard-category">{t(product.category.name)}</span>}
        <h3 className="pcard-title">
          <Link to={href}>{t(product.name)}</Link>
        </h3>
        {product.shortDescription && <p className="pcard-desc text-sm muted clamp-2">{t(product.shortDescription)}</p>}
        {product.reviewCount > 0 && <Rating value={product.averageRating} count={product.reviewCount} size={13} />}
        <div className="pcard-footer">
          <Price price={price} mrp={mrp} showOff={false} from unit={product.priceUnit} />
          <button
            type="button"
            className={`btn btn-sm ${added ? 'btn-gold' : 'btn-primary'} pcard-add`}
            onClick={handleAdd}
            disabled={soldOut || adding}
            aria-label={soldOut ? `${product.name} is currently unavailable` : `Add ${product.name} to your quote list`}
            title={t("Add to quote list")}
          >
            {adding ? <span className="spinner" aria-hidden="true" /> : added ? <Check size={15} /> : <ClipboardList size={15} />}
            <span>{t(soldOut ? 'Unavailable' : added ? 'Added' : 'Add to quote')}</span>
          </button>
        </div>
      </div>
    </article>
  );
};

export const ProductCardSkeleton = () => (
  <div className="pcard pcard-skeleton" aria-hidden="true">
    <div className="pcard-media" />
    <div className="pcard-body">
      <span className="skeleton" style={{ height: 10, width: '40%' }} />
      <span className="skeleton" style={{ height: 18, width: '85%' }} />
      <span className="skeleton" style={{ height: 12, width: '60%' }} />
      <span className="skeleton" style={{ height: 34, width: '100%', marginTop: 8 }} />
    </div>
  </div>
);

export default memo(ProductCard);
