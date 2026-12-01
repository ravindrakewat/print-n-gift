import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Star, Minus, Plus, X, ChevronLeft, ChevronRight, AlertTriangle, RefreshCw } from 'lucide-react';
import { formatINR, discountPercent } from '../../utils/format';
import { ENQUIRY_STATUS } from '../../utils/enquiry';
import { useT } from '../../i18n';

/* ─── Price ─────────────────────────────────────────────── */
export const Price = ({ price, mrp, size = 'md', showOff = true, from = false, unit }) => {
  const { t } = useT();
  const off = discountPercent(price, mrp);
  const fontSize = size === 'lg' ? 'var(--text-2xl)' : size === 'sm' ? 'var(--text-sm)' : undefined;
  return (
    <span className="price" style={fontSize ? { fontSize } : undefined}>
      {from && <span className="price-from">{t('From')}</span>}
      <span className="price-current">{formatINR(price)}</span>
      {unit === 'SQFT' && <span className="price-unit">{t('/ sq ft')}</span>}
      {off > 0 && (
        <>
          <span className="price-mrp">
            <span className="sr-only">Original price </span>
            {formatINR(mrp)}
          </span>
          {showOff && <span className="price-off">{t('{off}% off', { off })}</span>}
        </>
      )}
    </span>
  );
};

/* ─── Rating ────────────────────────────────────────────── */
export const Rating = ({ value = 0, count, size = 14, showValue = true }) => {
  const { t } = useT();
  const rounded = Math.round((Number(value) || 0) * 2) / 2;
  if (!count) {
    return <span className="rating muted text-sm">{t('No reviews yet')}</span>;
  }
  return (
    <span className="rating" aria-label={`Rated ${(Number(value) || 0).toFixed(1)} out of 5 from ${count} review${count === 1 ? '' : 's'}`}>
      <span className="rating-stars" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} size={size} className={i <= Math.round(rounded) ? '' : 'off'} fill="currentColor" strokeWidth={0} />
        ))}
      </span>
      {showValue && (
        <span aria-hidden="true">
          <strong>{(Number(value) || 0).toFixed(1)}</strong> <span className="muted">({count})</span>
        </span>
      )}
    </span>
  );
};

/* ─── Quantity stepper ──────────────────────────────────── */
export const QuantityStepper = ({ value, onChange, min = 1, max = 99, size = 'md', disabled = false, label = 'Quantity' }) => (
  <div className={`qty ${size === 'sm' ? 'qty-sm' : ''}`} role="group" aria-label={label}>
    <button type="button" onClick={() => onChange(value - 1)} disabled={disabled || value <= min} aria-label="Decrease quantity">
      <Minus size={16} />
    </button>
    <output aria-live="polite">{value}</output>
    <button type="button" onClick={() => onChange(value + 1)} disabled={disabled || value >= max} aria-label="Increase quantity">
      <Plus size={16} />
    </button>
  </div>
);

/* ─── Spinner ───────────────────────────────────────────── */
export const Spinner = ({ label = 'Loading' }) => (
  <span role="status" className="row" style={{ gap: 8 }}>
    <span className="spinner" aria-hidden="true" />
    <span className="sr-only">{label}</span>
  </span>
);

/* ─── Modal ─────────────────────────────────────────────── */
export const Modal = ({ open, onClose, title, children, footer, size }) => {
  const titleId = useId();
  const ref = useRef(null);
  const { t } = useT();

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'Tab' && ref.current) {
        const focusables = ref.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector('input, select, textarea, button:not(.modal-close)')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} className={`modal ${size === 'lg' ? 'modal-lg' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-header">
          <h2 id={titleId}>{t(title)}</h2>
          <button type="button" className="btn btn-ghost btn-icon btn-sm modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
};

/* ─── Confirm dialog ────────────────────────────────────── */
export const ConfirmDialog = ({ open, title, message, confirmLabel = 'Confirm', tone = 'primary', busy = false, onConfirm, onCancel, children }) => {
  const { t } = useT();
  return (
  <Modal
    open={open}
    onClose={busy ? undefined : onCancel}
    title={title}
    footer={
      <>
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>
          {t('Cancel')}
        </button>
        <button type="button" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />}
          {t(confirmLabel)}
        </button>
      </>
    }
  >
    {message && <p className="muted">{t(message)}</p>}
    {children}
  </Modal>
  );
};

/* ─── Empty & error states ──────────────────────────────── */
export const EmptyState = ({ icon: Icon, title, message, action }) => {
  const { t } = useT();
  return (
  <div className="empty-state">
    {Icon && (
      <div className="empty-state-icon" aria-hidden="true">
        <Icon size={30} />
      </div>
    )}
    <h2>{t(title)}</h2>
    {message && <p>{t(message)}</p>}
    {action && <div style={{ marginTop: 'var(--space-3)' }}>{action}</div>}
  </div>
  );
};

export const ErrorState = ({ title = 'Something went wrong', message = 'We could not load this right now.', onRetry }) => {
  const { t } = useT();
  return (
  <div className="empty-state" role="alert">
    <div className="empty-state-icon" style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger)' }} aria-hidden="true">
      <AlertTriangle size={30} />
    </div>
    <h2>{t(title)}</h2>
    <p>{t(message)}</p>
    {onRetry && (
      <button type="button" className="btn btn-primary" onClick={onRetry} style={{ marginTop: 'var(--space-3)' }}>
        <RefreshCw size={16} /> {t('Try again')}
      </button>
    )}
  </div>
  );
};

/* ─── Pagination ────────────────────────────────────────── */
const pageList = (page, pages) => {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page, page - 1, page + 1]);
  const list = [...set].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  const out = [];
  list.forEach((p, i) => {
    if (i > 0 && p - list[i - 1] > 1) out.push('…');
    out.push(p);
  });
  return out;
};

export const Pagination = ({ page, pages, onChange }) => {
  if (!pages || pages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      <button type="button" className="page-btn" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="Previous page">
        <ChevronLeft size={16} />
      </button>
      {pageList(page, pages).map((p, i) =>
        p === '…' ? (
          <span key={`gap-${i}`} className="muted" aria-hidden="true">
            …
          </span>
        ) : (
          <button key={p} type="button" className="page-btn" aria-current={p === page ? 'page' : undefined} onClick={() => onChange(p)}>
            {p}
          </button>
        )
      )}
      <button type="button" className="page-btn" onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="Next page">
        <ChevronRight size={16} />
      </button>
    </nav>
  );
};

/* ─── Form field ────────────────────────────────────────── */
export const Field = ({ label, hint, error, required, children, id, className = '' }) => {
  const autoId = useId();
  const { t } = useT();
  const fieldId = id || autoId;
  const child = React.Children.only(children);
  const describedBy = [hint && `${fieldId}-hint`, error && `${fieldId}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field ${className}`}>
      {label && (
        <label className="field-label" htmlFor={fieldId}>
          {t(label)}
          {required && <span className="req" aria-hidden="true">*</span>}
        </label>
      )}
      {React.cloneElement(child, {
        id: fieldId,
        'aria-invalid': error ? 'true' : undefined,
        'aria-describedby': describedBy,
        required: required || child.props.required,
      })}
      {hint && !error && (
        <span id={`${fieldId}-hint`} className="field-hint">
          {t(hint)}
        </span>
      )}
      {error && (
        <span id={`${fieldId}-error`} className="field-error">
          {t(error)}
        </span>
      )}
    </div>
  );
};

/* ─── Status badges ─────────────────────────────────────── */
const ORDER_STATUS = {
  PAYMENT_PENDING: ['Awaiting payment', 'warning'],
  PLACED: ['Placed', 'info'],
  CONFIRMED: ['Confirmed', 'info'],
  PROCESSING: ['Being prepared', 'info'],
  PACKED: ['Packed', 'info'],
  SHIPPED: ['Shipped', 'gold'],
  DELIVERED: ['Delivered', 'success'],
  CANCELLED: ['Cancelled', 'danger'],
  OUT_OF_STOCK_PENDING_REFUND: ['Out of stock · refund', 'danger'],
};
const PAYMENT_STATUS = {
  PENDING: ['Pending', 'warning'],
  PAID: ['Paid', 'success'],
  FAILED: ['Failed', 'danger'],
  REFUND_PENDING: ['Refund pending', 'warning'],
  REFUNDED: ['Refunded', 'info'],
};
const STOCK_STATUS = {
  IN_STOCK: ['In stock', 'success'],
  LOW_STOCK: ['Low stock', 'warning'],
  OUT_OF_STOCK: ['Out of stock', 'danger'],
};

export const StatusBadge = ({ status, kind = 'order' }) => {
  const { t } = useT();
  const map = kind === 'payment' ? PAYMENT_STATUS : kind === 'stock' ? STOCK_STATUS : kind === 'enquiry' ? ENQUIRY_STATUS : ORDER_STATUS;
  const [label, tone] = map[status] || [String(status || '—').replace(/_/g, ' ').toLowerCase(), ''];
  return <span className={`badge ${tone ? `badge-${tone}` : ''}`}>{t(label)}</span>;
};

export const orderStatusLabel = (status) => (ORDER_STATUS[status] || [status])[0];

/* ─── Skeleton ──────────────────────────────────────────── */
export const Skeleton = ({ width = '100%', height = 16, radius, style }) => (
  <span className="skeleton" aria-hidden="true" style={{ display: 'block', width, height, borderRadius: radius, ...style }} />
);
