import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles, Truck, Gift, ShieldCheck } from 'lucide-react';
import HeroCarousel from '../components/home/HeroCarousel';
import ProductCard, { ProductCardSkeleton } from '../components/product/ProductCard';
import { productService } from '../services/productService';
import { useCategories, usePageTitle } from '../hooks/useCategories';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { ErrorState } from '../components/ui';
import { errorMessage, formatINR } from '../utils/format';

const FALLBACK_CATEGORY_IMAGE = '/images/placeholder.svg';

const ProductSection = ({ id, eyebrow, title, link, products, loading }) => (
  <section className="section" aria-labelledby={id}>
    <div className="section-head">
      <div className="stack">
        <span className="eyebrow">{eyebrow}</span>
        <h2 id={id} className="h1">
          {title}
        </h2>
      </div>
      <Link to={link} className="btn btn-sm">
        View all <ArrowRight size={15} />
      </Link>
    </div>
    <div className="product-grid">
      {loading
        ? Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />)
        : products.map((p, i) => <ProductCard key={p._id} product={p} priority={i < 2} />)}
    </div>
  </section>
);

const Home = () => {
  usePageTitle();
  const { categories, loading: categoriesLoading } = useCategories();
  const settings = useStoreSettings();
  const [featured, setFeatured] = useState([]);
  const [latest, setLatest] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [feat, newest] = await Promise.all([
        productService.getProducts({ featured: 'true', limit: 8, sort: 'popular' }),
        productService.getProducts({ limit: 8, sort: 'newest' }),
      ]);
      setFeatured(feat.data || []);
      setLatest(newest.data || []);
    } catch (err) {
      setError(errorMessage(err, 'We could not load our products right now.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Avoid showing the same products twice when the catalogue is small.
  const featuredIds = new Set(featured.map((p) => p._id));
  const newArrivals = latest.filter((p) => !featuredIds.has(p._id)).slice(0, 4);

  const promises = [
    [Sparkles, 'Made to order', 'Every gift is printed with your details after you order.'],
    [Truck, 'Free delivery', `On all orders above ${formatINR(settings.freeShippingThreshold)}.`],
    [Gift, 'Gift ready', 'Gift wrapping and a greeting note, on request.'],
    [ShieldCheck, 'Secure checkout', settings.codAvailable ? 'UPI, cards, net banking or cash on delivery.' : 'UPI, cards and net banking.'],
  ];

  return (
    <>
      <HeroCarousel />

      <div className="container">
        {(categoriesLoading || categories.length > 0) && (
          <section className="section" aria-labelledby="categories-heading">
            <div className="section-head">
              <div className="stack">
                <span className="eyebrow">Shop by category</span>
                <h2 id="categories-heading" className="h1">
                  Something for every occasion
                </h2>
              </div>
            </div>
            <ul className="category-grid">
              {categoriesLoading
                ? Array.from({ length: 6 }, (_, i) => (
                    <li key={i} className="category-tile skeleton" aria-hidden="true" />
                  ))
                : categories.map((c) => (
                    <li key={c._id}>
                      <Link to={`/category/${c.slug}`} className="category-tile">
                        <img src={c.image || FALLBACK_CATEGORY_IMAGE} alt="" loading="lazy" decoding="async" width="400" height="500" />
                        <span className="category-tile-label">
                          {c.name}
                          <ArrowRight size={16} aria-hidden="true" />
                        </span>
                      </Link>
                    </li>
                  ))}
            </ul>
          </section>
        )}

        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <>
            {(loading || featured.length > 0) && (
              <ProductSection id="bestsellers-heading" eyebrow="Customer favourites" title="Our bestsellers" link="/shop?featured=true" products={featured} loading={loading} />
            )}

            <section className="promise-band" aria-label="Why Print-N-Gift">
              {promises.map(([Icon, title, text]) => (
                <div key={title} className="promise">
                  <span className="promise-icon" aria-hidden="true">
                    <Icon size={22} />
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </section>

            {(loading || newArrivals.length > 0) && (
              <ProductSection id="new-heading" eyebrow="Just added" title="New arrivals" link="/shop" products={newArrivals} loading={loading} />
            )}
          </>
        )}

        <section className="cta-band">
          <div>
            <span className="eyebrow" style={{ color: 'var(--accent-400)' }}>
              Made for your moment
            </span>
            <h2>Need a gift for a birthday, anniversary or event?</h2>
            <p>Browse our personalised gifts, or get in touch for bulk and custom orders.</p>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Link to="/shop" className="btn btn-gold btn-lg">
              Shop all gifts
            </Link>
            {settings.supportEmail && (
              <a href={`mailto:${settings.supportEmail}`} className="btn btn-lg cta-secondary">
                Contact us
              </a>
            )}
          </div>
        </section>
      </div>
    </>
  );
};

export default Home;
