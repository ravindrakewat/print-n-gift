import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pause, Play, ArrowRight } from 'lucide-react';
import bannerService from '../../services/bannerService';

const DEFAULT_SLIDES = [
  // Shown until banners are added under Admin → Banners. No photo: a branded background is used.
  {
    id: 'personalised',
    eyebrow: 'Personalised prints & gifts',
    title: 'Gifts that carry your story',
    subtitle: 'Mugs, frames, cushions and t-shirts printed with your photos, names and messages.',
    ctaText: 'Shop all gifts',
    ctaLink: '/shop',
  },
  {
    id: 'occasions',
    eyebrow: 'For every occasion',
    title: 'Birthdays, anniversaries & festivals',
    subtitle: 'Find a thoughtful, personalised gift for the people who matter most.',
    ctaText: 'Find a gift',
    ctaLink: '/shop',
  },
  {
    id: 'corporate',
    eyebrow: 'Bulk & corporate',
    title: 'Branded gifts for your team',
    subtitle: 'Custom printed merchandise with your logo, for events, clients and staff.',
    ctaText: 'Browse products',
    ctaLink: '/shop',
  },
];

const INTERVAL = 6000;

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
            image: b.imageUrl,
            eyebrow: DEFAULT_SLIDES[i % DEFAULT_SLIDES.length].eyebrow,
            title: b.title,
            subtitle: b.subtitle || '',
            ctaText: 'Shop now',
            ctaLink: b.linkUrl || '/shop',
          }))
        );
        setIndex(0);
      })
      .catch(() => {});
  }, []);

  const go = useCallback((i) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (!playing || hovered || reduceMotion || count < 2) return undefined;
    const t = setTimeout(() => go(index + 1), INTERVAL);
    return () => clearTimeout(t);
  }, [index, playing, hovered, reduceMotion, count, go]);

  const isExternal = (url) => /^https?:\/\//i.test(url);

  return (
    <section
      className="hero"
      aria-roledescription="carousel"
      aria-label="Featured collections"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={() => setHovered(false)}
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
          {s.image && <img src={s.image} alt="" loading={i === 0 ? 'eager' : 'lazy'} fetchpriority={i === 0 ? 'high' : undefined} decoding="async" />}
          <div className="hero-overlay" aria-hidden="true" />
          <div className="container hero-content">
            <span className="eyebrow hero-eyebrow">{s.eyebrow}</span>
            {i === 0 ? <h1 className="hero-title">{s.title}</h1> : <h2 className="hero-title">{s.title}</h2>}
            {s.subtitle && <p className="hero-subtitle">{s.subtitle}</p>}
            {isExternal(s.ctaLink) ? (
              <a href={s.ctaLink} className="btn btn-gold btn-lg" tabIndex={i === index ? 0 : -1} rel="noopener noreferrer">
                {s.ctaText} <ArrowRight size={18} />
              </a>
            ) : (
              <Link to={s.ctaLink} className="btn btn-gold btn-lg" tabIndex={i === index ? 0 : -1}>
                {s.ctaText} <ArrowRight size={18} />
              </Link>
            )}
          </div>
        </div>
      ))}

      {count > 1 && (
        <div className="container hero-controls">
          <div className="hero-dots" role="group" aria-label="Choose slide">
            {slides.map((s, i) => (
              <button key={s.id} type="button" aria-label={`Show slide ${i + 1}`} aria-current={i === index} onClick={() => go(i)} />
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            {!reduceMotion && (
              <button type="button" className="hero-btn" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
            )}
            <button type="button" className="hero-btn" onClick={() => go(index - 1)} aria-label="Previous slide">
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="hero-btn" onClick={() => go(index + 1)} aria-label="Next slide">
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export default HeroCarousel;
