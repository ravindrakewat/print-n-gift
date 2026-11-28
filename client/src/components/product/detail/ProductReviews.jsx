import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, BadgeCheck, MessageSquare } from 'lucide-react';
import reviewService from '../../../services/reviewService';
import { useAuth } from '../../../context/AuthContext';
import { Rating, Field } from '../../ui';
import { errorMessage, formatDate } from '../../../utils/format';

const StarInput = ({ value, onChange }) => (
  <div className="star-input" role="radiogroup" aria-label="Your rating">
    {[1, 2, 3, 4, 5].map((n) => (
      <label key={n} title={`${n} star${n > 1 ? 's' : ''}`}>
        <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
        <Star size={28} fill={n <= value ? 'currentColor' : 'none'} aria-hidden="true" />
        <span className="sr-only">
          {n} star{n > 1 ? 's' : ''}
        </span>
      </label>
    ))}
  </div>
);

export const ReviewForm = ({ productId, onSubmitted }) => {
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return setError('Choose a star rating.');
    if (!comment.trim()) return setError('Tell us a little about it.');
    setBusy(true);
    setError('');
    try {
      await reviewService.createReview(productId, { rating, title: title.trim(), comment: comment.trim() });
      onSubmitted();
    } catch (err) {
      setError(errorMessage(err, 'Could not submit your review.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card card-body stack" onSubmit={submit} noValidate>
      <h3 className="h3">Write a review</h3>
      <StarInput value={rating} onChange={setRating} />
      <Field label="Title" hint="Optional">
        <input className="input" value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Your review" required>
        <textarea className="textarea" value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} />
      </Field>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} Submit review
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

  return (
    <section id="reviews" className="section pdp-reviews" aria-labelledby="reviews-heading">
      <div className="section-head">
        <div className="stack">
          <span className="eyebrow">Reviews</span>
          <h2 id="reviews-heading" className="h1">
            What customers say
          </h2>
        </div>
        <Rating value={product.averageRating} count={product.reviewCount} size={18} />
      </div>

      <div className="pdp-reviews-grid">
        <div className="stack">
          {submitted ? (
            <div className="alert alert-success" role="status">
              <BadgeCheck size={18} />
              <span>Thanks! Your review has been sent for moderation and will appear once approved.</span>
            </div>
          ) : !isAuthenticated ? (
            <div className="card card-body stack">
              <p className="muted">Bought this? Sign in to share your experience.</p>
              <Link to="/login" state={{ from: { pathname: window.location.pathname } }} className="btn btn-primary">
                Sign in to review
              </Link>
            </div>
          ) : eligibility?.canReview ? (
            <ReviewForm productId={product._id} onSubmitted={() => setSubmitted(true)} />
          ) : eligibility ? (
            <div className="card card-body">
              <p className="muted">{eligibility.message}</p>
            </div>
          ) : null}
        </div>

        <div>
          {!loading && reviews.length === 0 ? (
            <div className="empty-state" style={{ paddingBlock: 'var(--space-8)' }}>
              <div className="empty-state-icon" aria-hidden="true">
                <MessageSquare size={28} />
              </div>
              <h3 className="h3">No reviews yet</h3>
              <p>Be the first to review this after your order arrives.</p>
            </div>
          ) : (
            <ul className="review-list">
              {reviews.map((r) => {
                const name = r.user ? `${r.user.firstName || ''} ${(r.user.lastName || '').charAt(0)}`.trim() : r.name;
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
                    <p className="text-sm muted row" style={{ gap: 6 }}>
                      <strong style={{ color: 'var(--ink-700)' }}>{name || 'Customer'}</strong>
                      {r.isVerifiedPurchase && (
                        <span className="badge badge-success">
                          <BadgeCheck size={12} /> Verified purchase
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
              {loading && <span className="spinner" aria-hidden="true" />} Show more reviews
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

export default ProductReviews;
