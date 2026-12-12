import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';
import { useT } from '../../i18n';

const reduceMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Storefront scroll helpers, all driven by one passive, rAF-throttled scroll listener:
 *  - a thin brand-coloured reading-progress bar,
 *  - `data-scroll-dir` / `data-scrolled` on <html> so CSS can compact or hide the header,
 *  - a gentle parallax on the home hero image (skipped with reduced motion),
 *  - a back-to-top button after two screens of scrolling.
 * Nothing here takes over scrolling; it only reads the position.
 */
const ScrollUI = () => {
  const { t } = useT();
  const location = useLocation();
  const barRef = useRef(null);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    let lastY = window.scrollY;
    let frame = 0;
    const still = reduceMotion();

    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const max = root.scrollHeight - window.innerHeight;
      if (barRef.current) barRef.current.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;

      // Ignore tiny jitters (momentum scrolling) before flipping direction.
      if (Math.abs(y - lastY) > 6) {
        root.dataset.scrollDir = y > lastY && y > 160 ? 'down' : 'up';
        lastY = y;
      }
      root.dataset.scrolled = y > 8 ? 'true' : 'false';
      setShowTop(y > window.innerHeight * 2);

      if (!still) {
        const hero = document.querySelector('.hero');
        if (hero) {
          const h = hero.offsetHeight;
          if (y < h) hero.style.setProperty('--hero-shift', `${Math.round(y * 0.22)}px`);
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      delete root.dataset.scrollDir;
      delete root.dataset.scrolled;
    };
  }, []);

  // A new page starts with the header shown.
  useEffect(() => {
    document.documentElement.dataset.scrollDir = 'up';
  }, [location.pathname]);

  return (
    <>
      <div className="scroll-progress" aria-hidden="true">
        <span ref={barRef} />
      </div>
      <button
        type="button"
        className={`back-to-top ${showTop ? 'is-shown' : ''}`}
        onClick={() => window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' })}
        aria-label={t('Back to top')}
        tabIndex={showTop ? 0 : -1}
        aria-hidden={!showTop}
      >
        <ArrowUp size={20} aria-hidden="true" />
      </button>
    </>
  );
};

export default ScrollUI;
