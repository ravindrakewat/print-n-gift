import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { handleImageError } from '../../../utils/imageUtils';
import { t } from '../../../i18n';

/**
 * Product gallery: main image with thumbnails (desktop), swipeable strip (mobile),
 * and a keyboard-accessible full-screen viewer.
 */
const ProductGallery = ({ product, images }) => {
  const [index, setIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const stripRef = useRef(null);
  const count = images.length;

  useEffect(() => setIndex(0), [product?._id]);

  const go = useCallback((next) => setIndex((i) => (next + count) % count), [count]);

  // Keep the mobile scroll-snap strip in sync with the selected index.
  const onStripScroll = () => {
    const el = stripRef.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== index) setIndex(i);
  };
  const selectThumb = (i) => {
    setIndex(i);
    const el = stripRef.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!viewerOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setViewerOpen(false);
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'ArrowLeft') go(index - 1);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [viewerOpen, index, go]);

  return (
    <div className="pdp-gallery">
      {count > 1 && (
        <div className="pdp-thumbs" role="tablist" aria-label={t("Product images")}>
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Image ${i + 1} of ${count}`}
              className="pdp-thumb"
              onClick={() => selectThumb(i)}
            >
              <img src={src} alt="" loading="lazy" width="80" height="80" onError={handleImageError(product)} />
            </button>
          ))}
        </div>
      )}

      <div className="pdp-stage">
        <div className="pdp-strip" ref={stripRef} onScroll={onStripScroll}>
          {images.map((src, i) => (
            <div className="pdp-slide" key={src} aria-hidden={i !== index}>
              <img
                src={src}
                alt={i === 0 ? product.name : `${product.name}, view ${i + 1}`}
                loading={i === 0 ? 'eager' : 'lazy'}
                fetchpriority={i === 0 ? 'high' : undefined}
                width="900"
                height="900"
                onError={handleImageError(product)}
              />
            </div>
          ))}
        </div>
        <button type="button" className="pdp-zoom" onClick={() => setViewerOpen(true)} aria-label={t("View full screen")}>
          <Expand size={18} />
        </button>
        {count > 1 && (
          <>
            <button type="button" className="pdp-nav pdp-nav-prev desktop-only" onClick={() => selectThumb((index - 1 + count) % count)} aria-label={t("Previous image")}>
              <ChevronLeft size={20} />
            </button>
            <button type="button" className="pdp-nav pdp-nav-next desktop-only" onClick={() => selectThumb((index + 1) % count)} aria-label={t("Next image")}>
              <ChevronRight size={20} />
            </button>
            <div className="pdp-dots mobile-only" aria-hidden="true">
              {images.map((src, i) => (
                <span key={src} className={i === index ? 'on' : ''} />
              ))}
            </div>
          </>
        )}
      </div>

      {viewerOpen &&
        createPortal(
          <div className="pdp-viewer" role="dialog" aria-modal="true" aria-label={`${product.name} images`} onClick={(e) => e.target === e.currentTarget && setViewerOpen(false)}>
            <button type="button" className="pdp-viewer-close" onClick={() => setViewerOpen(false)} aria-label={t("Close")} autoFocus>
              <X size={22} />
            </button>
            {count > 1 && (
              <button type="button" className="pdp-viewer-nav prev" onClick={() => go(index - 1)} aria-label={t("Previous image")}>
                <ChevronLeft size={26} />
              </button>
            )}
            <img src={images[index]} alt={`${product.name}, image ${index + 1} of ${count}`} onError={handleImageError(product)} />
            {count > 1 && (
              <button type="button" className="pdp-viewer-nav next" onClick={() => go(index + 1)} aria-label={t("Next image")}>
                <ChevronRight size={26} />
              </button>
            )}
            <p className="pdp-viewer-count">
              {index + 1} / {count}
            </p>
          </div>,
          document.body
        )}
    </div>
  );
};

export default ProductGallery;
