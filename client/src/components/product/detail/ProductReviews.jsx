import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, BadgeCheck, MessageSquare, Camera, X } from 'lucide-react';
import reviewService from '../../../services/reviewService';
import { useAuth } from '../../../context/AuthContext';
import { Rating, Field, Modal } from '../../ui';
import { errorMessage, formatDate } from '../../../utils/format';
import { compressImage } from '../../../utils/enquiry';
import { t } from '../../../i18n';

const MAX_PHOTOS = 4;
const RATING_WORDS = ['', 'Poor', 'Not good', 'Okay', 'Good', 'Excellent'];

const StarInput = ({ value, onChange }) => (
  <div className="star-input-wrap">
    <div className="star-input" role="radiogroup" aria-label={t('Your rating')}>
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} title={t(RATING_WORDS[n])}>
          <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
          <Star size={30} fill={n <= value ? 'currentColor' : 'none'} aria-hidden="true" />
          <span className="sr-only">{t(RATING_WORDS[n])}</span>
        </label>
      ))}
    </div>
    {value > 0 && <span className="star-input-word">{t(RATING_WORDS[value])}</span>}
  </div>
);

export const ReviewForm = ({ productId, onSubmitted }) => {
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [photos, setPhotos] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);

  const addPhotos = async (fileList) => {
    setError('');
    const room = MAX_PHOTOS - photos.length;
    const incoming = Array.from(fileList || []).slice(0, Math.max(0, room));
    if (!incoming.length) return;
    setProcessing(true);
    const added = [];
    for (const file of incoming) {
      try {
        added.push({ ...(await compressImage(file)), key: `${file.name}-${file.size}-${Math.random()}` });
      } catch (err) {
        setError(err.message);
      }
    }
    setPhotos((list) => [...list, ...added].slice(0, MAX_PHOTOS));
    setProcessing(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return setError(t('Choose a star rating.'));
    if (!comment.trim()) return setError(t('Tell us a little about it.'));
    setBusy(true);
    setError('');
    try {
      await reviewService.createReview(productId, {
        rating,
        title: title.trim(),
        comment: comment.trim(),
        images: photos.map((p) => p.data),
      });
      onSubmitted();
    } catch (err) {
      setError(errorMessage(err, t('Could not submit your review.')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card card-body stack" onSubmit={submit} noValidate>
      <h3 className="h3">{t('Write a review')}</h3>
      <StarInput value={rating} onChange={setRating} />
      <Field label={t('Your review')} required>
        <textarea
          className="textarea"
          value={comment}
          maxLength={2000}
          onChange={(e) => setComment(e.target.value)}
          placeholder={t('How was the print quality, finishing and delivery?')}
        />
      </Field>
      <Field label={t('Title')} hint={t('Optional')}>
        <input className="input" value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
      </Field>

      <div className="field">
        <span className="field-label">{t('Photos')}</span>
        <span className="field-hint">{t('Optional — show how it looks (up to {n} photos).', { n: MAX_PHOTOS })}</span>
        <ul className="thumb-grid review-photo-pick" aria-label={t('Selected photos')}>
          {photos.map((p, i) => (
            <li key={p.key}>
              <img src={p.data} alt={t('Photo {n}', { n: i + 1 })} />
              <button type="button" onClick={() => setPhotos((list) => list.filter((_, j) => j !== i))} aria-label={t('Remove photo {n}', { n: i + 1 })}>
                <X size={14} />
              </button>
            </li>
          ))}
          {photos.length < MAX_PHOTOS && (
            <li>
              <button type="button" className="review-photo-add" onClick={() => fileInput.current?.click()} disabled={processing}>
                {processing ? <span className="spinner" aria-hidden="true" /> : <Camera size={22} aria-hidden="true" />}
                <span>{t('Add photo')}</span>
              </button>
            </li>
          )}
        </ul>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(e) => {
            addPhotos(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div>
        <button type="submit" className="btn btn-primary" disabled={busy || processing}>
          {busy && <span className="spinner" aria-hidden="true" />} {t('Submit review')}
        </button>
      </div>
    </form>
  );
};

const ProductReviews = ({ product }) => {
  const { isAuthenticated } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [eligibility, setEligibility] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [viewing, setViewing] = useState(null); // { images, index }

  const load = useCallback(
    async (nextPage) => {
      setLoading(true);
      try {
        const res = await reviewService.getProductReviews(product._id, { page: nextPage, limit: 6 });
        const list = Array.isArray(res?.data) ? res.data : [];
        setReviews((prev) => (nextPage === 1 ? list : [...prev, ...list]));
        setPage(nextPage);
        setPages(res?.pagination?.pages || 1);
      } catch (_) {
        if (nextPage === 1) setReviews([]);
      } finally {
        setLoading(false);
      }
    },
    [product._id]
  );

  useEffect(() => {
    load(1);
  }, [load]);

  useEffect(() => {
    if (!isAuthenticated) return;
    reviewService
      .checkEligibility(product._id)
      .then((res) => setEligibility(res.data || null))
      .catch(() => setEligibility(null));
  }, [isAuthenticated, product._id]);

  const current = viewing && viewing.images[viewing.index];

  return (
    <section id="reviews" className="section pdp-reviews" aria-labelledby="reviews-heading">
      <div className="section-head">
        <div className="stack">
          <span className="eyebrow">{t('Reviews')}</span>
          <h2 id="reviews-heading" className="h1">
            {t('What customers say')}
          </h2>
        </div>
        <Rating value={product.averageRating} count={product.reviewCount} size={18} />
      </div>

      <div className="pdp-reviews-grid">
        <div className="stack">
          {submitted ? (
            <div className="alert alert-success" role="status">
              <BadgeCheck size={18} />
              <span>{t('Thanks! Your review has been sent for moderation and will appear once approved.')}</span>
            </div>
          ) : !isAuthenticated ? (
            <div className="card card-body stack">
              <p className="muted">{t('Got your order from us? Sign in to share your experience and photos.')}</p>
              <Link to="/login" state={{ from: { pathname: window.location.pathname, hash: '#reviews' } }} className="btn btn-primary">
                {t('Sign in to review')}
              </Link>
            </div>
          ) : eligibility?.canReview ? (
            <ReviewForm productId={product._id} onSubmitted={() => setSubmitted(true)} />
          ) : eligibility ? (
            <div className="card card-body">
              <p className="muted">{t(eligibility.message)}</p>
            </div>
          ) : null}
        </div>

        <div>
          {!loading && reviews.length === 0 ? (
            <div className="empty-state" style={{ paddingBlock: 'var(--space-8)' }}>
              <div className="empty-state-icon" aria-hidden="true">
                <MessageSquare size={28} />
              </div>
              <h3 className="h3">{t('No reviews yet')}</h3>
              <p>{t('Be the first to share your experience and photos.')}</p>
            </div>
          ) : (
            <ul className="review-list">
              {reviews.map((r) => {
                const name = r.user ? `${r.user.firstName || ''} ${(r.user.lastName || '').charAt(0)}`.trim() : r.name;
                const images = Array.isArray(r.images) ? r.images.filter((img) => img && img.url) : [];
                return (
                  <li key={r._id} className="review">
                    <div className="row-between">
                      <Rating value={r.rating} count={1} showValue={false} />
                      <time className="text-xs muted" dateTime={r.createdAt}>
                        {formatDate(r.createdAt)}
                      </time>
                    </div>
                    {r.title && <h3 className="review-title">{r.title}</h3>}
                    <p>{r.comment}</p>
                    {images.length > 0 && (
                      <ul className="review-photos" aria-label={t('Customer photos')}>
                        {images.map((img, i) => (
                          <li key={img._id}>
                            <button type="button" onClick={() => setViewing({ images, index: i })} aria-label={t('View photo {n}', { n: i + 1 })}>
                              <img src={img.url} alt="" loading="lazy" decoding="async" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-sm muted row" style={{ gap: 6 }}>
                      <strong style={{ color: 'var(--ink-700)' }}>{name || t('Customer')}</strong>
                      {r.isVerifiedPurchase && (
                        <span className="badge badge-success">
                          <BadgeCheck size={12} /> {t('Verified purchase')}
                        </span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {page < pages && (
            <button type="button" className="btn" onClick={() => load(page + 1)} disabled={loading} style={{ marginTop: 'var(--space-4)' }}>
              {loading && <span className="spinner" aria-hidden="true" />} {t('Show more reviews')}
            </button>
          )}
        </div>
      </div>

      <Modal open={Boolean(current)} onClose={() => setViewing(null)} title="Customer photo" size="lg">
        {current && (
          <div className="review-photo-view">
            <img src={current.url} alt="" />
            {viewing.images.length > 1 && (
              <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
                {viewing.images.map((img, i) => (
                  <button
                    key={img._id}
                    type="button"
                    className={`review-photo-dot ${i === viewing.index ? 'is-active' : ''}`}
                    onClick={() => setViewing((v) => ({ ...v, index: i }))}
                    aria-label={t('View photo {n}', { n: i + 1 })}
                  >
                    <img src={img.url} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
};

export default ProductReviews;
