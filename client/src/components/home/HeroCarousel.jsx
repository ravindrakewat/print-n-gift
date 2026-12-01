import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pause, Play, ArrowRight } from 'lucide-react';
import bannerService from '../../services/bannerService';
import { t } from '../../i18n';

/**
 * Shown until banners are added under Admin → Banners. Photos live in /public/images/hero
 * (free-licence stock photography; replace with your own shoots any time).
 */
const DEFAULT_SLIDES = [
  {
    id: 'personalised',
    image: '/images/hero/gifts.jpg',
    eyebrow: 'Personalised prints & gifts',
    title: 'Gifts that carry your story',
    subtitle: 'Mugs, frames, cushions, name plates and keepsakes — made with your photos, names and messages.',
    ctaText: 'Explore gifts',
    ctaLink: '/shop',
    secondaryText: 'Request a custom design',
    secondaryLink: '/enquiry',
  },
  {
    id: 'laser',
    image: '/images/hero/laser.jpg',
    eyebrow: 'Laser cut & engraved',
    title: 'Crafted in wood, made just for you',
    subtitle: 'Precision-engraved name plates, photo plaques, wall art and keepsakes — previewed before we cut.',
    ctaText: 'Shop laser gifts',
    ctaLink: '/category/laser-cut-engraved',
    secondaryText: 'See name plates',
    secondaryLink: '/category/name-plate',
  },
  {
    id: 'hoarding',
    image: '/images/hoarding/hero.jpg',
    eyebrow: 'Hoarding & Signage',
    title: 'Hoardings & shop boards — printed and installed',
    subtitle: 'Flex, star flex, ACP, glow sign and LED boards in any size. Own printing machine, own installation team, free site visit.',
    ctaText: 'See rates & get a quote',
    ctaLink: '/hoarding',
    secondaryText: 'Get a free quote',
    secondaryLink: '/hoarding?quote=hoarding',
  },
  {
    id: 'corporate',
    image: '/images/hero/corporate.jpg',
    eyebrow: 'Corporate & bulk gifting',
    title: 'Branded gifts your team will keep',
    subtitle: 'Welcome kits, awards and desk gifts with your logo. Free mock-up and special bulk pricing.',
    ctaText: 'Get a bulk quote',
    ctaLink: '/enquiry',
    secondaryText: 'Corporate gifts',
    secondaryLink: '/category/corporate-gifts',
  },
];

const INTERVAL = 6500;
const isExternal = (url) => /^https?:\/\//i.test(url || '');

const CtaLink = ({ to, className, children, tabIndex }) =>
  isExternal(to) ? (
    <a href={to} className={className} tabIndex={tabIndex} rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <Link to={to} className={className} tabIndex={tabIndex}>
      {children}
    </Link>
  );

const HeroCarousel = () => {
  const [slides, setSlides] = useState(DEFAULT_SLIDES);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const touchX = useRef(null);
  const count = slides.length;
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // Banners managed under Admin → Banners replace the defaults when present.
  useEffect(() => {
    bannerService
      .getPublicBanners()
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        if (!list.length) return;
        setSlides(
          list.map((b, i) => ({
            id: b._id,
            image: b.imageUrl || DEFAULT_SLIDES[i % DEFAULT_SLIDES.length].image,
            eyebrow: DEFAULT_SLIDES[i % DEFAULT_SLIDES.length].eyebrow,
            title: b.title,
            subtitle: b.subtitle || '',
            ctaText: 'Shop now',
            ctaLink: b.linkUrl || '/shop',
            secondaryText: 'Request a quote',
            secondaryLink: '/enquiry',
          }))
        );
        setIndex(0);
      })
      .catch(() => {});
  }, []);

  const go = useCallback((i) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (!playing || hovered || reduceMotion || count < 2) return undefined;
    const timer = setTimeout(() => go(index + 1), INTERVAL);
    return () => clearTimeout(timer);
  }, [index, playing, hovered, reduceMotion, count, go]);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowLeft') go(index - 1);
    if (e.key === 'ArrowRight') go(index + 1);
  };

  return (
    <section
      className="hero"
      aria-roledescription="carousel"
      aria-label={t("Featured collections")}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={() => setHovered(false)}
      onKeyDown={onKeyDown}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 45) go(index + (dx < 0 ? 1 : -1));
        touchX.current = null;
      }}
    >
      {slides.map((s, i) => (
        <div
          key={s.id}
          className={`hero-slide ${i === index ? 'is-active' : ''}`}
          role="group"
          aria-roledescription="slide"
          aria-label={`${i + 1} of ${count}`}
          aria-hidden={i !== index}
        >
          {s.image && (
            <img
              src={s.image}
              alt=""
              width="1920"
              height="900"
              loading={i === 0 ? 'eager' : 'lazy'}
              fetchpriority={i === 0 ? 'high' : undefined}
              decoding="async"
            />
          )}
          <div className="hero-overlay" aria-hidden="true" />
          <div className="container hero-content">
            <span className="eyebrow hero-eyebrow">{t(s.eyebrow)}</span>
            {i === 0 ? <h1 className="hero-title">{t(s.title)}</h1> : <h2 className="hero-title">{t(s.title)}</h2>}
            {s.subtitle && <p className="hero-subtitle">{t(s.subtitle)}</p>}
            <div className="hero-ctas">
              <CtaLink to={s.ctaLink} className="btn btn-gold btn-lg" tabIndex={i === index ? 0 : -1}>
                {t(s.ctaText)} <ArrowRight size={18} />
              </CtaLink>
              {s.secondaryText && (
                <CtaLink to={s.secondaryLink} className="btn btn-lg hero-secondary" tabIndex={i === index ? 0 : -1}>
                  {t(s.secondaryText)}
                </CtaLink>
              )}
            </div>
          </div>
        </div>
      ))}

      {count > 1 && (
        <div className="container hero-controls">
          <div className="hero-dots" role="group" aria-label={t("Choose slide")}>
            {slides.map((s, i) => (
              <button key={s.id} type="button" aria-label={`Show slide ${i + 1}`} aria-current={i === index} onClick={() => go(i)}>
                {i === index && playing && !hovered && !reduceMotion && <span style={{ animationDuration: `${INTERVAL}ms` }} />}
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            {!reduceMotion && (
              <button type="button" className="hero-btn" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
            )}
            <button type="button" className="hero-btn" onClick={() => go(index - 1)} aria-label={t("Previous slide")}>
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="hero-btn" onClick={() => go(index + 1)} aria-label={t("Next slide")}>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export default HeroCarousel;
