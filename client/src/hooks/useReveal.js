import { useEffect } from 'react';

const reduceMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Fades children of `ref` in as they enter the viewport, once each.
 * `selector` picks the children (default: direct children). Items get a small staggered
 * delay by position so a row of cards arrives one after another. Re-runs when `deps` change
 * (e.g. a new page of products). With reduced motion or no IntersectionObserver nothing is hidden.
 */
export const useReveal = (ref, deps = [], { selector = ':scope > *', stagger = 60, maxDelay = 360 } = {}) => {
  useEffect(() => {
    const root = ref.current;
    if (!root || reduceMotion() || typeof IntersectionObserver === 'undefined') return undefined;
    const items = Array.from(root.querySelectorAll(selector)).filter((el) => !el.classList.contains('is-revealed'));
    if (!items.length) return undefined;

    let batch = 0;
    let batchTimer = null;
    const observer = new IntersectionObserver(
      (entries) => {
        entries
          .filter((e) => e.isIntersecting)
          .forEach((e) => {
            // Items that enter together are staggered; the counter resets after a quiet moment.
            e.target.style.setProperty('--reveal-delay', `${Math.min(batch * stagger, maxDelay)}ms`);
            e.target.classList.add('is-revealed');
            observer.unobserve(e.target);
            batch += 1;
          });
        clearTimeout(batchTimer);
        batchTimer = setTimeout(() => (batch = 0), 120);
      },
      { rootMargin: '0px 0px -40px 0px', threshold: 0.08 }
    );
    items.forEach((el) => {
      el.classList.add('reveal');
      observer.observe(el);
    });
    return () => {
      observer.disconnect();
      clearTimeout(batchTimer);
      // Never leave content hidden if the list is torn down mid-animation.
      items.forEach((el) => el.classList.add('is-revealed'));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
};

export default useReveal;
