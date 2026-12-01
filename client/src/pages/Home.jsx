import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Send, Palette, BadgeIndianRupee, Truck, Sparkles, ShieldCheck, Users, Clock, MessageCircle, Check, Printer, MapPin } from 'lucide-react';
import { useT } from '../i18n';
import HeroCarousel from '../components/home/HeroCarousel';
import ProductCard, { ProductCardSkeleton } from '../components/product/ProductCard';
import { productService } from '../services/productService';
import { useCategories, usePageTitle } from '../hooks/useCategories';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { ErrorState } from '../components/ui';
import { errorMessage } from '../utils/format';
import { whatsappLink } from '../utils/enquiry';
import { categoryImage } from '../utils/imageUtils';

const ProductSection = ({ id, eyebrow, title, link, products, loading }) => {
  const { t } = useT();
  return (
  <section className="section" aria-labelledby={id}>
    <div className="section-head">
      <div className="stack">
        <span className="eyebrow">{t(eyebrow)}</span>
        <h2 id={id} className="h1">
          {t(title)}
        </h2>
      </div>
      <Link to={link} className="btn btn-sm">
        {t('View all')} <ArrowRight size={15} />
      </Link>
    </div>
    <div className="product-grid">
      {loading
        ? Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />)
        : products.map((p, i) => <ProductCard key={p._id} product={p} priority={i < 2} />)}
    </div>
  </section>
  );
};

const Home = () => {
  usePageTitle();
  const { t } = useT();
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

  // Bestsellers when the admin has marked some; otherwise the newest products lead.
  const featuredIds = new Set(featured.map((p) => p._id));
  const leading = featured.length ? featured.slice(0, 4) : latest.slice(0, 4);
  const leadingIds = new Set(leading.map((p) => p._id));
  const newArrivals = latest.filter((p) => !leadingIds.has(p._id) && !featuredIds.has(p._id)).slice(0, 4);

  const hours = settings.enquiryResponseHours || 24;
  const steps = [
    [Send, 'Share your idea', 'Pick a product or describe what you need. Add your text, photo or logo.'],
    [Palette, 'Free design mock-up', t('We contact you within {hours} hours with a design preview and price.', { hours })],
    [BadgeIndianRupee, 'Approve & pay', 'Happy with the design? Confirm and pay — never before that.'],
    [Truck, 'Made & delivered', 'Crafted, quality-checked and delivered to your door.'],
  ];
  const trust = [
    [Sparkles, 'Made to order', 'Personalised for you'],
    [Palette, 'Free mock-up', 'See it before we make it'],
    [ShieldCheck, 'Pay after approval', 'No advance to enquire'],
    [Clock, t('Reply in {hours} hours', { hours }), 'WhatsApp, call or email'],
  ];
  const wa = whatsappLink(settings.whatsappNumber, "Hi Print-N-Gift! I'd like to discuss a bulk / corporate order.");

  return (
    <>
      <HeroCarousel />

      <div className="trust-strip">
        <ul className="container trust-list" aria-label={t('Why shop with us')}>
          {trust.map(([Icon, title, text]) => (
            <li key={title}>
              <Icon size={20} aria-hidden="true" />
              <span>
                <strong>{t(title)}</strong>
                <span>{t(text)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="container">
        {(categoriesLoading || categories.length > 0) && (
          <section className="section" aria-labelledby="categories-heading">
            <div className="section-head">
              <div className="stack">
                <span className="eyebrow">{t('Shop by category')}</span>
                <h2 id="categories-heading" className="h1">
                  {t('Something for every occasion')}
                </h2>
              </div>
              <Link to="/shop" className="btn btn-sm">
                {t('All products')} <ArrowRight size={15} />
              </Link>
            </div>
            <ul className="category-grid">
              {categoriesLoading
                ? Array.from({ length: 8 }, (_, i) => <li key={i} className="category-tile skeleton" aria-hidden="true" />)
                : categories.map((c) => (
                    <li key={c._id}>
                      <Link to={c.slug === 'hoarding-signage' ? '/hoarding' : `/category/${c.slug}`} className="category-tile">
                        <img src={categoryImage(c)} alt="" loading="lazy" decoding="async" width="640" height="800" onError={(e) => (e.currentTarget.src = '/images/placeholder.svg')} />
                        <span className="category-tile-label">
                          <span>{t(c.name)}</span>
                          <span className="category-tile-cta">
                            {t('Explore')} <ArrowRight size={14} aria-hidden="true" />
                          </span>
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
          (loading || leading.length > 0) && (
            <ProductSection
              id="bestsellers-heading"
              eyebrow={featured.length ? 'Customer favourites' : 'Popular picks'}
              title={featured.length ? 'Our bestsellers' : 'Gifts people love'}
              link={featured.length ? '/shop?featured=true' : '/shop'}
              products={leading}
              loading={loading}
            />
          )
        )}
      </div>

      <div className="container">
        <section className="home-signage" aria-labelledby="signage-heading">
          <div className="home-signage-body">
            <span className="eyebrow">{t('Hoarding & Signage')}</span>
            <h2 id="signage-heading" className="h1">
              {t('Hoardings & shop boards — printed and installed')}
            </h2>
            <p>{t('Flex, star flex, vinyl, sunboard, ACP, glow sign and LED boards in any size. Printed on our own machine, installed by our own team.')}</p>
            <ul className="home-signage-points">
              <li><Printer size={16} aria-hidden="true" /> {t('Own printing machine')}</li>
              <li><Users size={16} aria-hidden="true" /> {t('Own installation team')}</li>
              <li><MapPin size={16} aria-hidden="true" /> {t('Free site visit')}</li>
            </ul>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <Link to="/hoarding" className="btn btn-gold btn-lg">
                {t('See rates & get a quote')} <ArrowRight size={18} />
              </Link>
            </div>
          </div>
          <div className="home-signage-img" style={{ backgroundImage: 'url(/images/hoarding/install.jpg)' }} role="img" aria-label={t('Our team installing a shop board')} />
        </section>
      </div>

      <section className="how-band" aria-labelledby="how-heading">
        <div className="container">
          <div className="section-head how-head">
            <div className="stack">
              <span className="eyebrow">{t('How ordering works')}</span>
              <h2 id="how-heading" className="h1">
                {t('Personalised in four simple steps')}
              </h2>
              <p className="lead">{t('No payment to enquire. You see your design and agree the price first.')}</p>
            </div>
            <Link to="/enquiry" className="btn btn-primary">
              {t('Start your enquiry')} <ArrowRight size={16} />
            </Link>
          </div>
          <ol className="how-grid">
            {steps.map(([Icon, title, text], i) => (
              <li key={title} className="how-card">
                <span className="how-num" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="how-card-icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="container">
        {!error && (loading || newArrivals.length > 0) && (
          <ProductSection id="new-heading" eyebrow="Just added" title="New arrivals" link="/shop?sort=newest" products={newArrivals} loading={loading} />
        )}

        <section className="corporate-band" aria-labelledby="corporate-heading">
          <div className="corporate-media">
            <img src="/images/hero/corporate.jpg" alt="A branded welcome gift with a mug on an office desk" loading="lazy" decoding="async" width="1920" height="900" />
          </div>
          <div className="corporate-body">
            <span className="eyebrow">{t('Corporate & bulk orders')}</span>
            <h2 id="corporate-heading">{t('Gifts with your brand, made to impress')}</h2>
            <p>{t('Welcome kits, employee awards, client gifts and event giveaways — personalised with your logo and delivered on time.')}</p>
            <ul className="corporate-points">
              <li>
                <Check size={16} aria-hidden="true" /> {t('Free design mock-up with your logo')}
              </li>
              <li>
                <Check size={16} aria-hidden="true" /> {t('Special pricing from 25+ pieces')}
              </li>
              <li>
                <Check size={16} aria-hidden="true" /> {t('GST invoice for your company')}
              </li>
              <li>
                <Users size={16} aria-hidden="true" /> {t('One contact from quote to delivery')}
              </li>
            </ul>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <Link to="/enquiry" className="btn btn-gold btn-lg">
                {t('Get a bulk quote')} <ArrowRight size={18} />
              </Link>
              {wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-lg cta-secondary">
                  <MessageCircle size={18} /> {t('WhatsApp us')}
                </a>
              ) : (
                <Link to="/category/corporate-gifts" className="btn btn-lg cta-secondary">
                  {t('Corporate gifts')}
                </Link>
              )}
            </div>
          </div>
        </section>
      </div>
    </>
  );
};

export default Home;
