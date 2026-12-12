import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X, SearchX, Search, ChevronDown, Star } from 'lucide-react';
import { productService } from '../../services/productService';
import { useCategories } from '../../hooks/useCategories';
import { useReveal } from '../../hooks/useReveal';
import ProductCard, { ProductCardSkeleton } from './ProductCard';
import { Pagination, EmptyState, ErrorState } from '../ui';
import { errorMessage, formatINR } from '../../utils/format';
import { t, useT } from '../../i18n';

const SORTS = [
  ['newest', 'Newest'],
  ['popular', 'Most reviewed'],
  ['rating', 'Top rated'],
  ['priceLow', 'Price: low to high'],
  ['priceHigh', 'Price: high to low'],
];
const PAGE_SIZE = 12;
const PRICE_RANGES = [
  ['', '500', 'Under ₹500'],
  ['500', '1000', '₹500 – ₹1,000'],
  ['1000', '2500', '₹1,000 – ₹2,500'],
  ['2500', '', 'Above ₹2,500'],
];
const RATINGS = ['4', '3'];
const EMPTY_FILTERS = { category: '', minPrice: '', maxPrice: '', minRating: '', featured: '' };

/** One collapsible filter block. Native <details> keeps it keyboard and screen-reader friendly. */
const FilterSection = ({ title, children, defaultOpen = true }) => (
  <details className="filter-section" open={defaultOpen}>
    <summary>
      <span>{title}</span>
      <ChevronDown size={16} aria-hidden="true" />
    </summary>
    <div className="filter-section-body">{children}</div>
  </details>
);

/**
 * The filter controls, shared by the desktop sidebar (applies at once) and the
 * mobile drawer (edits a draft until "Show results").
 */
const FilterFields = ({ value, onChange, categories, instant }) => {
  const [min, setMin] = useState(value.minPrice);
  const [max, setMax] = useState(value.maxPrice);
  useEffect(() => {
    setMin(value.minPrice);
    setMax(value.maxPrice);
  }, [value.minPrice, value.maxPrice]);

  const rangeActive = (lo, hi) => value.minPrice === lo && value.maxPrice === hi;
  const badRange = Boolean(min && max && Number(min) > Number(max));
  const setPrice = (k, v) => (k === 'minPrice' ? setMin(v) : setMax(v));
  // The drawer edits a draft, so typed prices go straight into it.
  const typePrice = (k) => (e) => {
    setPrice(k, e.target.value);
    if (!instant) onChange({ [k]: e.target.value });
  };

  return (
    <>
      {categories.length > 0 && (
        <FilterSection title={t('Category')}>
          <ul className="filter-list">
            <li>
              <button type="button" aria-pressed={!value.category} onClick={() => onChange({ category: '' })}>
                {t('All products')}
              </button>
            </li>
            {categories.map((c) => (
              <li key={c._id}>
                <button type="button" aria-pressed={value.category === c.slug} onClick={() => onChange({ category: c.slug })}>
                  {t(c.name)}
                </button>
              </li>
            ))}
          </ul>
        </FilterSection>
      )}

      <FilterSection title={t('Price')}>
        <div className="filter-chips">
          {PRICE_RANGES.map(([lo, hi, label]) => (
            <button
              key={label}
              type="button"
              className="chip"
              aria-pressed={rangeActive(lo, hi)}
              onClick={() => (rangeActive(lo, hi) ? onChange({ minPrice: '', maxPrice: '' }) : onChange({ minPrice: lo, maxPrice: hi }))}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <form
          className="filter-price"
          onSubmit={(e) => {
            e.preventDefault();
            if (!badRange) onChange({ minPrice: min, maxPrice: max });
          }}
        >
          <input className="input input-sm" type="number" inputMode="numeric" min="0" placeholder={t('Min ₹')} aria-label={t('Minimum price')} value={min} onChange={typePrice('minPrice')} />
          <span aria-hidden="true">–</span>
          <input className="input input-sm" type="number" inputMode="numeric" min="0" placeholder={t('Max ₹')} aria-label={t('Maximum price')} value={max} onChange={typePrice('maxPrice')} />
          {instant && (
            <button type="submit" className="btn btn-sm" disabled={badRange}>
              {t('Go')}
            </button>
          )}
        </form>
        {badRange && (
          <p className="filter-error" role="alert">
            {t('Minimum is above maximum')}
          </p>
        )}
      </FilterSection>

      <FilterSection title={t('Rating')} defaultOpen={Boolean(value.minRating)}>
        <div className="filter-chips">
          {RATINGS.map((r) => (
            <button key={r} type="button" className="chip" aria-pressed={value.minRating === r} onClick={() => onChange({ minRating: value.minRating === r ? '' : r })}>
              <Star size={13} fill="currentColor" strokeWidth={0} aria-hidden="true" /> {t('{n} & up', { n: r })}
            </button>
          ))}
        </div>
      </FilterSection>

      <FilterSection title={t('Availability')}>
        <label className="check">
          <input type="checkbox" checked={value.featured === 'true'} onChange={(e) => onChange({ featured: e.target.checked ? 'true' : '' })} /> {t('Bestsellers only')}
        </label>
      </FilterSection>
    </>
  );
};

const CustomHelp = () => (
  <div className="filter-help">
    <strong>{t('Can’t find it?')}</strong>
    <p>{t('We make custom pieces too. Tell us your idea and get a free mock-up.')}</p>
    <Link to="/enquiry" className="btn btn-sm btn-primary">
      {t('Request a custom order')}
    </Link>
  </div>
);

/** Desktop sidebar: filters apply as soon as they are chosen. */
const FilterSidebar = ({ filters, categories, search, update, activeCount, clearAll }) => {
  const navigate = useNavigate();
  const [q, setQ] = useState(search);
  useEffect(() => setQ(search), [search]);

  return (
    <aside className="catalog-sidebar" aria-label={t('Filters')}>
      <div className="filter-head">
        <h2>{t('Filters')}</h2>
        {activeCount > 0 && (
          <button type="button" className="link-btn" onClick={clearAll}>
            {t('Clear all')}
          </button>
        )}
      </div>
      <form
        role="search"
        className="input-group filter-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <Search size={16} aria-hidden="true" />
        <input className="input input-sm" type="search" placeholder={t('Search products')} aria-label={t('Search products')} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <FilterFields value={filters} onChange={update} categories={categories} instant />
      <CustomHelp />
    </aside>
  );
};

/** Mobile / tablet filter panel that slides in from the side. */
const FilterDrawer = ({ open, onClose, filters, categories, onApply }) => {
  const [draft, setDraft] = useState(filters);
  const panelRef = useRef(null);
  useEffect(() => {
    if (open) setDraft(filters);
  }, [open, filters]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = panelRef.current.querySelectorAll('button, [href], input, select, summary, [tabindex]:not([tabindex="-1"])');
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    setTimeout(() => panelRef.current?.querySelector('.filter-drawer-close')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const badRange = Boolean(draft.minPrice && draft.maxPrice && Number(draft.minPrice) > Number(draft.maxPrice));
  const pick = ({ category, minPrice, maxPrice, minRating, featured }) => ({ category, minPrice, maxPrice, minRating, featured });

  return createPortal(
    <div className="filter-drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panelRef} className="filter-drawer" role="dialog" aria-modal="true" aria-labelledby="filter-drawer-title">
        <div className="filter-drawer-head">
          <h2 id="filter-drawer-title">{t('Filters')}</h2>
          <button type="button" className="btn btn-ghost btn-icon btn-sm filter-drawer-close" onClick={onClose} aria-label={t('Close filters')}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="filter-drawer-body">
          <FilterFields value={draft} onChange={(c) => setDraft((d) => ({ ...d, ...c }))} categories={categories} instant={false} />
        </div>
        <div className="filter-drawer-foot">
          <button type="button" className="btn" onClick={() => onApply(EMPTY_FILTERS)}>
            {t('Reset')}
          </button>
          <button type="button" className="btn btn-primary" disabled={badRange} onClick={() => onApply(pick(draft))}>
            {t('Show results')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

/**
 * URL-driven product listing shared by Shop, Category and Search.
 * `fixedCategory` (slug) locks the category; `search` adds a text query.
 */
const CatalogView = ({ fixedCategory = '', search = '' }) => {
  useT();
  const [params, setParams] = useSearchParams();
  const { categories } = useCategories();
  const [data, setData] = useState({ products: [], pagination: { total: 0, page: 1, pages: 1 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const topRef = useRef(null);
  const gridRef = useRef(null);

  const filters = useMemo(
    () => ({
      category: fixedCategory || params.get('category') || '',
      minPrice: params.get('minPrice') || '',
      maxPrice: params.get('maxPrice') || '',
      minRating: params.get('minRating') || '',
      featured: params.get('featured') || '',
      sort: params.get('sort') || 'newest',
      page: Math.max(1, Number.parseInt(params.get('page'), 10) || 1),
    }),
    [params, fixedCategory]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = { ...filters, limit: PAGE_SIZE, search: search || undefined };
      Object.keys(query).forEach((k) => (query[k] === '' || query[k] === undefined) && delete query[k]);
      const res = await productService.getProducts(query);
      setData({ products: res.data || [], pagination: res.pagination || { total: 0, page: 1, pages: 1 } });
    } catch (err) {
      setError(errorMessage(err, 'We could not load the products right now.'));
    } finally {
      setLoading(false);
    }
  }, [filters, search]);

  useEffect(() => {
    load();
  }, [load]);

  const { products, pagination } = data;
  useReveal(gridRef, [products, loading], { selector: ':scope > .pcard' });

  const update = (changes, { keepPage = false } = {}) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (fixedCategory) next.delete('category');
    if (!keepPage) next.delete('page');
    setParams(next);
  };

  const goToPage = (page) => {
    update({ page: page > 1 ? String(page) : '' }, { keepPage: true });
    // Back to the top of the results (not the page), so the heading stays in view.
    const top = topRef.current ? topRef.current.getBoundingClientRect().top + window.scrollY - 96 : 0;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };

  const categoryName = (slug) => {
    const c = categories.find((x) => x.slug === slug);
    return c ? t(c.name) : slug;
  };
  const activeFilters = [
    !fixedCategory && filters.category && { key: 'category', label: categoryName(filters.category) },
    (filters.minPrice || filters.maxPrice) && {
      key: 'price',
      label: `${filters.minPrice ? formatINR(filters.minPrice) : '₹0'} – ${filters.maxPrice ? formatINR(filters.maxPrice) : t('any')}`,
    },
    filters.minRating && { key: 'minRating', label: t('{n} & up', { n: `${filters.minRating}★` }) },
    filters.featured === 'true' && { key: 'featured', label: t('Bestsellers') },
  ].filter(Boolean);

  const clearFilter = (key) => (key === 'price' ? update({ minPrice: '', maxPrice: '' }) : update({ [key]: '' }));
  const clearAll = () => update(EMPTY_FILTERS);
  const sidebarCategories = fixedCategory ? [] : categories;

  const total = pagination.total || 0;
  const from = total ? (pagination.page - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(total, (pagination.page - 1) * PAGE_SIZE + products.length);

  return (
    <div className="catalog-layout" ref={topRef}>
      <FilterSidebar filters={filters} categories={sidebarCategories} search={search} update={update} activeCount={activeFilters.length} clearAll={clearAll} />
      <div className="catalog-main">
        {!fixedCategory && categories.length > 0 && (
          <div className="chip-row catalog-chips" role="group" aria-label={t('Categories')}>
            <button type="button" className="chip" aria-pressed={!filters.category} onClick={() => update({ category: '' })}>
              {t('All')}
            </button>
            {categories.map((c) => (
              <button key={c._id} type="button" className="chip" aria-pressed={filters.category === c.slug} onClick={() => update({ category: c.slug })}>
                {t(c.name)}
              </button>
            ))}
          </div>
        )}

        <div className="catalog-toolbar">
          <p className="catalog-count" aria-live="polite">
            {loading ? (
              <span className="skeleton catalog-count-skeleton" aria-label={t('Loading…')} />
            ) : total > PAGE_SIZE ? (
              t('Showing {from}–{to} of {total} products', { from, to, total })
            ) : (
              t(total === 1 ? '{total} product' : '{total} products', { total })
            )}
          </p>
          <div className="catalog-tools">
            <button type="button" className="btn btn-sm catalog-filter-btn" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
              <SlidersHorizontal size={15} aria-hidden="true" /> {t('Filters')}
              {activeFilters.length > 0 && <span className="catalog-filter-count">{activeFilters.length}</span>}
            </button>
            <label className="catalog-sort">
              <span className="catalog-sort-label">{t('Sort by')}</span>
              <select className="select input-sm" value={filters.sort} onChange={(e) => update({ sort: e.target.value === 'newest' ? '' : e.target.value })}>
                {SORTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {activeFilters.length > 0 && (
          <div className="active-filters" role="group" aria-label={t('Active filters')}>
            {activeFilters.map((f) => (
              <button key={f.key} type="button" className="active-filter" onClick={() => clearFilter(f.key)} aria-label={t('Remove filter {label}', { label: f.label })}>
                {f.label} <X size={13} aria-hidden="true" />
              </button>
            ))}
            <button type="button" className="link-btn" onClick={clearAll}>
              {t('Clear all')}
            </button>
          </div>
        )}

        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : loading ? (
          <div className="product-grid" aria-busy="true">
            {Array.from({ length: 8 }, (_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={search ? t('No results for “{q}”', { q: search }) : t('No products found')}
            message={activeFilters.length ? t('Try removing a filter or two.') : t('Try another search, or send us an enquiry for something custom.')}
            action={
              activeFilters.length ? (
                <button type="button" className="btn btn-primary" onClick={clearAll}>
                  {t('Clear filters')}
                </button>
              ) : search ? (
                <Link to="/shop" className="btn btn-primary">
                  {t('Browse all products')}
                </Link>
              ) : (
                <Link to="/enquiry" className="btn btn-primary">
                  {t('Request a custom order')}
                </Link>
              )
            }
          />
        ) : (
          <>
            <div className="product-grid" ref={gridRef}>
              {products.map((p, i) => (
                <ProductCard key={p._id} product={p} priority={i < 4} />
              ))}
            </div>
            <Pagination page={pagination.page} pages={pagination.pages} onChange={goToPage} />
          </>
        )}
      </div>

      <FilterDrawer
        open={filtersOpen}
        onClose={closeFilters}
        filters={filters}
        categories={sidebarCategories}
        onApply={(f) => {
          update(f);
          setFiltersOpen(false);
        }}
      />
    </div>
  );
};

export default CatalogView;
