import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Send, Gift } from 'lucide-react';
import { productService } from '../services/productService';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import { getProductGallery } from '../utils/imageUtils';
import { errorMessage } from '../utils/format';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { useQuickEnquiry } from '../components/enquiry/QuickEnquiry';
import { WhatsAppIcon } from '../components/common/WhatsAppButton';
import { track, trackContact } from '../utils/tracking';
import { whatsappLink, productEnquiryMessage } from '../utils/enquiry';
import ProductGallery from '../components/product/detail/ProductGallery';
import BuyBox from '../components/product/detail/BuyBox';
import ProductInfo from '../components/product/detail/ProductInfo';
import ProductReviews from '../components/product/detail/ProductReviews';
import ProductCard, { ProductCardSkeleton } from '../components/product/ProductCard';
import { Price, EmptyState, ErrorState, Skeleton } from '../components/ui';
import { t } from '../i18n';

// Optional, admin-configured showcase section: loaded only when a product uses it.
const ProductPromoSlider = lazy(() => import('../components/product/ProductPromoSlider'));

const ProductDetailsSkeleton = () => (
  <div className="container page" aria-busy="true">
    <Skeleton width={220} height={14} style={{ margin: '1rem 0 1.5rem' }} />
    <div className="pdp-layout">
      <Skeleton height={0} style={{ aspectRatio: '1 / 1', height: 'auto' }} radius="var(--radius-lg)" />
      <div className="stack">
        <Skeleton width="30%" height={12} />
        <Skeleton width="85%" height={38} />
        <Skeleton width="40%" height={16} />
        <Skeleton width="35%" height={30} />
        <Skeleton height={60} />
        <Skeleton height={52} radius={999} />
      </div>
    </div>
  </div>
);

const ProductDetails = () => {
  const { slug, id } = useParams();
  const identifier = slug || id;
  const { addToCart, loading: cartBusy } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const settings = useStoreSettings();
  const quick = useQuickEnquiry();

  const [product, setProduct] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [related, setRelated] = useState(null);
  const [showSticky, setShowSticky] = useState(false);
  const actionsRef = useRef(null);

  usePageTitle(product?.seoTitle || product?.name);

  const load = async () => {
    setStatus('loading');
    try {
      const res = await productService.getProductBySlug(identifier);
      setProduct(res.data);
      setStatus('ready');
      window.scrollTo(0, 0);
    } catch (err) {
      setError(errorMessage(err, 'We could not load this product.'));
      setStatus(err.response?.status === 404 ? 'missing' : 'error');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identifier]);

  // Meta description for search engines and link previews.
  useEffect(() => {
    if (!product) return;
    const content = product.seoDescription || product.shortDescription || '';
    let tag = document.querySelector('meta[name="description"]');
    if (!tag) {
      tag = document.createElement('meta');
      tag.name = 'description';
      document.head.appendChild(tag);
    }
    if (content) tag.content = content;
  }, [product]);

  // Tell Meta which product was viewed (for ad optimisation and retargeting).
  useEffect(() => {
    if (product) track('ViewContent', { content_ids: [product._id], content_name: product.name, content_type: 'product', value: product.sellingPrice, currency: 'INR' });
  }, [product?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Related products from the same category.
  useEffect(() => {
    if (!product?.category?.slug) return;
    let active = true;
    setRelated(null);
    productService
      .getProducts({ category: product.category.slug, limit: 5 })
      .then((res) => active && setRelated((res.data || []).filter((p) => p._id !== product._id).slice(0, 4)))
      .catch(() => active && setRelated([]));
    return () => {
      active = false;
    };
  }, [product?._id, product?.category?.slug]);

  // Sticky purchase bar on small screens once the main buttons scroll away.
  useEffect(() => {
    const el = actionsRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([entry]) => setShowSticky(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [status]);

  const gallery = useMemo(() => getProductGallery(product), [product]);

  if (status === 'loading') return <ProductDetailsSkeleton />;
  if (status === 'missing') {
    return (
      <div className="container page">
        <EmptyState
          icon={Gift}
          title={t("We couldn’t find that product")}
          message="It may have been removed or renamed. Browse our other personalised gifts, or send us an enquiry for something custom."
          action={<Link to="/shop" className="btn btn-primary">{t("Browse all products")}</Link>}
        />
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

  const liked = isInWishlist(product._id);
  // The quote list holds up to 99 of an item; the exact quantity is set on the enquiry form.
  const add = (qty) => addToCart(product, Math.min(99, qty));
  const quickQuote = (qty) => quick.open({ product, quantity: qty, title: 'Get a free quote' });
  const wa = whatsappLink(settings.whatsappNumber, productEnquiryMessage(product, 1));

  return (
    <>
      <div className="container page">
        <Breadcrumbs
          items={[
            { label: 'Shop', link: '/shop' },
            ...(product.category ? [{ label: product.category.name, link: `/category/${product.category.slug}` }] : []),
            { label: product.name },
          ]}
        />

        <div className="pdp-layout">
          <ProductGallery product={product} images={gallery} />
          <BuyBox
            ref={actionsRef}
            product={product}
            settings={settings}
            liked={liked}
            busy={cartBusy}
            onToggleWishlist={() => toggleWishlist(product)}
            onAdd={add}
            onQuickQuote={quickQuote}
          />
        </div>

        <div className="pdp-details">
          <ProductInfo product={product} settings={settings} />
        </div>

        {product.showPromoSlider && product.promoSliderImages?.length > 0 ? (
          <Suspense fallback={null}>
            <ProductPromoSlider product={product} style={{ marginBlock: 'var(--space-12)' }} />
          </Suspense>
        ) : null}

        <ProductReviews product={product} />

        {(related === null || related.length > 0) && (
          <section className="section" aria-labelledby="related-heading">
            <div className="section-head">
              <div className="stack">
                <span className="eyebrow">{t("You may also like")}</span>
                <h2 id="related-heading" className="h1">
                  More from {product.category?.name || 'our store'}
                </h2>
              </div>
              {product.category?.slug && (
                <Link to={`/category/${product.category.slug}`} className="link">
                  {t("View all")}
                </Link>
              )}
            </div>
            <div className="product-grid">
              {related === null
                ? Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />)
                : related.map((p) => <ProductCard key={p._id} product={p} />)}
            </div>
          </section>
        )}
      </div>

      <div className={`pdp-sticky ${showSticky ? 'is-visible' : ''}`} aria-hidden={!showSticky}>
        <div className="pdp-sticky-info">
          <p className="truncate pdp-sticky-name">{t(product.name)}</p>
          <Price price={product.sellingPrice} mrp={product.mrp} size="sm" showOff={false} from unit={product.priceUnit} />
        </div>
        <div className="row" style={{ gap: 8, flex: 'none' }}>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-icon btn-whatsapp" aria-label={t("Chat on WhatsApp")} tabIndex={showSticky ? 0 : -1} onClick={() => trackContact('whatsapp')}>
              <WhatsAppIcon size={18} />
            </a>
          )}
          <button type="button" className="btn btn-primary" onClick={() => quickQuote(1)} tabIndex={showSticky ? 0 : -1}>
            <Send size={16} /> {t("Get a quote")}
          </button>
        </div>
      </div>
    </>
  );
};

export default ProductDetails;
