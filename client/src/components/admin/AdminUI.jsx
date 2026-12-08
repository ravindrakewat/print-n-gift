import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, ChevronLeft, Inbox } from 'lucide-react';
import { Pagination, ErrorState } from '../ui';
import { errorMessage } from '../../utils/format';
import { useT } from '../../i18n';
import { BRAND } from '../../config/brand';

/* ─── Page header ───────────────────────────────────────── */
export const PageHeader = ({ title, description, back, actions }) => {
  const { t } = useT();
  useEffect(() => {
    document.title = `${title} · Admin | ${BRAND}`;
  }, [title]);
  return (
    <header className="admin-page-header">
      <div>
        {back && (
          <Link to={back.to} className="admin-back">
            <ChevronLeft size={16} /> {t(back.label)}
          </Link>
        )}
        <h1>{t(title)}</h1>
        {description && <p className="muted">{t(description)}</p>}
      </div>
      {actions && <div className="admin-page-actions">{actions}</div>}
    </header>
  );
};

/* ─── Stat card ─────────────────────────────────────────── */
export const StatCard = ({ label, value, hint, icon: Icon, tone = 'emerald', to, loading }) => {
  const { t } = useT();
  const body = (
    <>
      <div className="stat-top">
        <span className="stat-label">{t(label)}</span>
        {Icon && (
          <span className={`stat-icon tone-${tone}`} aria-hidden="true">
            <Icon size={18} />
          </span>
        )}
      </div>
      {loading ? <span className="skeleton" style={{ display: 'block', height: 30, width: '60%' }} /> : <strong className="stat-value">{value}</strong>}
      {hint && <span className="stat-hint">{t(hint)}</span>}
    </>
  );
  return to ? (
    <Link to={to} className="stat-card is-link">
      {body}
    </Link>
  ) : (
    <div className="stat-card">{body}</div>
  );
};

/* ─── Toolbar ───────────────────────────────────────────── */
export const Toolbar = ({ children }) => <div className="admin-toolbar">{children}</div>;

export const SearchBox = ({ value, onChange, placeholder = 'Search…', label = 'Search' }) => {
  const { t } = useT();
  const [text, setText] = useState(value || '');
  const timer = useRef(null);
  useEffect(() => setText(value || ''), [value]);
  const update = (v) => {
    setText(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(v.trim()), 350);
  };
  return (
    <div className="input-group admin-search">
      <Search size={16} aria-hidden="true" />
      <input className="input input-sm" type="search" aria-label={t(label)} placeholder={t(placeholder)} value={text} onChange={(e) => update(e.target.value)} />
    </div>
  );
};

export const FilterSelect = ({ label, value, onChange, options }) => {
  const { t } = useT();
  return (
  <select className="select input-sm admin-filter" aria-label={label} value={value || ''} onChange={(e) => onChange(e.target.value)}>
    {options.map(([v, l]) => (
      <option key={v} value={v}>
        {t(l)}
      </option>
    ))}
  </select>
  );
};

/* ─── URL-synced list loader ────────────────────────────── */
/**
 * Keeps page, search and filters in the URL (shareable, back-button friendly) and loads
 * data with `fetcher(params)`, which must resolve to the API body { data, pagination }.
 */
export const useAdminList = (fetcher, { filterKeys = [], limit = 20 } = {}) => {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState({ rows: null, pagination: null, error: '' });

  const query = useMemo(() => {
    const q = { page: Math.max(1, Number.parseInt(params.get('page'), 10) || 1), limit, search: params.get('search') || '' };
    filterKeys.forEach((k) => (q[k] = params.get(k) || ''));
    return q;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, limit]);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, error: '' }));
    try {
      const clean = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== '' && v !== undefined));
      const res = await fetcher(clean);
      // Extra keys some lists return alongside rows (counts, totals, summaries).
      setState({ rows: res.data || [], pagination: res.pagination || null, statusCounts: res.statusCounts, totals: res.totals, byMethod: res.byMethod, summary: res.summary, error: '' });
    } catch (err) {
      setState({ rows: [], pagination: null, error: errorMessage(err, 'Could not load this list.') });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  const set = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, String(v)) : next.delete(k)));
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  };

  return { ...state, query, set, reload: load, loading: state.rows === null };
};

/* ─── Data table ────────────────────────────────────────── */
/**
 * columns: [{ key, header, render?(row), align?: 'right', width?, hideOnMobile? }]
 * On small screens each row becomes a card with "label: value" lines.
 */
export const DataTable = ({ columns, rows, rowKey = '_id', loading, error, onRetry, empty, pagination, onPageChange, caption }) => {
  const { t } = useT();
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  return (
    <div className="admin-table-card">
      <div className="table-wrap data-table">
        <table className="table">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={c.align === 'right' ? 'num' : ''} style={c.width ? { width: c.width } : undefined}>
                  {t(c.header)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 6 }, (_, i) => (
                  <tr key={i} aria-hidden="true">
                    {columns.map((c) => (
                      <td key={c.key} data-label={t(c.header)}>
                        <span className="skeleton" style={{ display: 'block', height: 14, width: `${50 + ((i * 13 + c.key.length * 7) % 45)}%` }} />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row) => (
                  <tr key={row[rowKey]}>
                    {columns.map((c) => (
                      <td key={c.key} data-label={t(c.header)} className={`${c.align === 'right' ? 'num' : ''} ${c.hideOnMobile ? 'hide-mobile' : ''}`}>
                        {c.render ? c.render(row) : row[c.key] ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
        {!loading && rows.length === 0 && (
          <div className="empty-state" style={{ paddingBlock: 'var(--space-10)' }}>
            <div className="empty-state-icon" aria-hidden="true">
              <Inbox size={28} />
            </div>
            <h3 className="h3">{t(empty?.title || 'Nothing here yet')}</h3>
            {empty?.message && <p>{t(empty.message)}</p>}
            {empty?.action}
          </div>
        )}
      </div>
      {pagination && pagination.pages > 1 && (
        <div className="admin-table-foot">
          <span className="text-sm muted">
            {t('{total} total · page {page} of {pages}', pagination)}
          </span>
          <Pagination page={pagination.page} pages={pagination.pages} onChange={onPageChange} />
        </div>
      )}
    </div>
  );
};

/* ─── Section card ──────────────────────────────────────── */
export const Panel = ({ title, actions, children, padded = true }) => {
  const { t } = useT();
  return (
  <section className="card admin-panel">
    {(title || actions) && (
      <div className="card-header">
        {title && <h2 className="card-title">{t(title)}</h2>}
        {actions}
      </div>
    )}
    <div className={padded ? 'card-body' : ''}>{children}</div>
  </section>
  );
};

/* ─── Toast (admin) ─────────────────────────────────────── */
export const useToast = () => {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const { t } = useT();
  const show = useCallback((message, tone = 'success') => {
    clearTimeout(timer.current);
    setToast({ message, tone });
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);
  const node = (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && (
        <div className={`toast ${toast.tone === 'error' ? 'toast-error' : ''}`} key={toast.message}>
          <span>{t(toast.message)}</span>
        </div>
      )}
    </div>
  );
  return [show, node];
};
