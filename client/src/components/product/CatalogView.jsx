import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X, SearchX, Search } from 'lucide-react';
import { productService } from '../../services/productService';
import { useCategories } from '../../hooks/useCategories';
import ProductCard, { ProductCardSkeleton } from './ProductCard';
import { Pagination, EmptyState, ErrorState, Modal, Field } from '../ui';
import { errorMessage, formatINR } from '../../utils/format';
import { t } from '../../i18n';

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

/** Desktop sidebar: filters apply as soon as they are chosen. */
const FilterSidebar = ({ filters, categories, fixedCategory, search, update }) => {
  const navigate = useNavigate();
  const [q, setQ] = useState(search);
  const [min, setMin] = useState(filters.minPrice);
  const [max, setMax] = useState(filters.maxPrice);
  useEffect(() => setQ(search), [search]);
  useEffect(() => {
    setMin(filters.minPrice);
    setMax(filters.maxPrice);
  }, [filters.minPrice, filters.maxPrice]);
  const rangeActive = (lo, hi) => filters.minPrice === lo && filters.maxPrice === hi;

  return (
    <aside className="catalog-sidebar" aria-label={t("Filters")}>
      <form
        role="search"
        className="input-group"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <Search size={16} aria-hidden="true" />
        <input className="input input-sm" type="search" placeholder={t("Search products")} aria-label={t("Search products")} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>

      {!fixedCategory && categories.length > 0 && (
        <div className="filter-group">
          <h2 className="filter-title">{t("Category")}</h2>
          <ul className="filter-list">
            <li>
              <button type="button" aria-pressed={!filters.category} onClick={() => update({ category: '' })}>
                {t("All products")}
              </button>
            </li>
            {categories.map((c) => (
              <li key={c._id}>
                <button type="button" aria-pressed={filters.category === c.slug} onClick={() => update({ category: c.slug })}>
                  {t(c.name)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="filter-group">
        <h2 className="filter-title">{t("Starting price")}</h2>
        <div className="filter-chips">
          {PRICE_RANGES.map(([lo, hi, label]) => (
            <button key={label} type="button" className="chip" aria-pressed={rangeActive(lo, hi)} onClick={() => (rangeActive(lo, hi) ? update({ minPrice: '', maxPrice: '' }) : update({ minPrice: lo, maxPrice: hi }))}>
              {t(label)}
            </button>
          ))}
        </div>
        <form
          className="filter-price"
          onSubmit={(e) => {
            e.preventDefault();
            update({ minPrice: min, maxPrice: max });
          }}
        >
          <input className="input input-sm" type="number" inputMode="numeric" min="0" placeholder={t("Min ₹")} aria-label={t("Minimum price")} value={min} onChange={(e) => setMin(e.target.value)} />
          <span aria-hidden="true">–</span>
          <input className="input input-sm" type="number" inputMode="numeric" min="0" placeholder={t("Max ₹")} aria-label={t("Maximum price")} value={max} onChange={(e) => setMax(e.target.value)} />
          <button type="submit" className="btn btn-sm" disabled={Boolean(min && max && Number(min) > Number(max))}>
            {t("Go")}
          </button>
        </form>
      </div>

      <div className="filter-group">
        <label className="check">
          <input type="checkbox" checked={filters.featured === 'true'} onChange={(e) => update({ featured: e.target.checked ? 'true' : '' })} /> {t("Bestsellers only")}
        </label>
      </div>

      <div className="filter-help">
        <strong>{t("Can’t find it?")}</strong>
        <p>{t("We make custom pieces too. Tell us your idea and get a free mock-up.")}</p>
        <Link to="/enquiry" className="btn btn-sm btn-primary">
          {t("Request a custom order")}
        </Link>
      </div>
    </aside>
  );
};

/**
 * URL-driven product listing shared by Shop, Category and Search.
 * `fixedCategory` (slug) locks the category; `search` adds a text query.
 */
const CatalogView = ({ fixedCategory = '', search = '' }) => {
  const [params, setParams] = useSearchParams();
  const { categories } = useCategories();
  const [data, setData] = useState({ products: [], pagination: { total: 0, page: 1, pages: 1 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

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

  const update = (changes, { keepPage = false } = {}) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!keepPage) next.delete('page');
    setParams(next);
  };

  const goToPage = (page) => {
    update({ page: page > 1 ? String(page) : '' }, { keepPage: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeFilters = [
    !fixedCategory && filters.category && {
      key: 'category',
      label: categories.find((c) => c.slug === filters.category)?.name || filters.category,
    },
    (filters.minPrice || filters.maxPrice) && {
      key: 'price',
      label: `${filters.minPrice ? formatINR(filters.minPrice) : '₹0'} – ${filters.maxPrice ? formatINR(filters.maxPrice) : 'any'}`,
    },
    filters.minRating && { key: 'minRating', label: `${filters.minRating}★ & up` },
    filters.featured === 'true' && { key: 'featured', label: 'Bestsellers' },
  ].filter(Boolean);

  const clearFilter = (key) => (key === 'price' ? update({ minPrice: '', maxPrice: '' }) : update({ [key]: '' }));
  const clearAll = () => update({ category: fixedCategory ? '' : '', minPrice: '', maxPrice: '', minRating: '', featured: '' });

  const { products, pagination } = data;

  return (
    <div className="catalog-layout">
      <FilterSidebar filters={filters} categories={categories} fixedCategory={fixedCategory} search={search} update={update} />
      <div className="catalog-main">
      {!fixedCategory && categories.length > 0 && (
        <div className="chip-row catalog-chips" role="group" aria-label={t("Categories")} style={{ marginBottom: 'var(--space-5)' }}>
          <button type="button" className="chip" aria-pressed={!filters.category} onClick={() => update({ category: '' })}>
            {t("All")}
          </button>
          {categories.map((c) => (
            <button key={c._id} type="button" className="chip" aria-pressed={filters.category === c.slug} onClick={() => update({ category: c.slug })}>
              {t(c.name)}
            </button>
          ))}
        </div>
      )}

      <div className="catalog-toolbar">
        <p className="muted text-sm" aria-live="polite">
          {loading ? 'Loading…' : `${pagination.total || 0} ${pagination.total === 1 ? 'item' : 'items'}`}
        </p>
        <div className="row" style={{ gap: 'var(--space-2)' }}>
          <button type="button" className="btn btn-sm catalog-filter-btn" onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal size={15} /> Filters{activeFilters.length ? ` (${activeFilters.length})` : ''}
          </button>
          <label className="sr-only" htmlFor="catalog-sort">
            {t("Sort by")}
          </label>
          <select id="catalog-sort" className="select input-sm" style={{ width: 'auto', borderRadius: 999 }} value={filters.sort} onChange={(e) => update({ sort: e.target.value === 'newest' ? '' : e.target.value })}>
            {SORTS.map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeFilters.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)', marginBottom: 'var(--space-5)' }}>
          {activeFilters.map((f) => (
            <button key={f.key} type="button" className="chip is-active" onClick={() => clearFilter(f.key)} aria-label={`Remove filter ${f.label}`}>
              {f.label} <X size={14} />
            </button>
          ))}
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>
            {t("Clear all")}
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
          title={search ? `No results for “${search}”` : 'Nothing here yet'}
          message={activeFilters.length ? 'Try removing a filter or two.' : 'Try another search, or send us an enquiry for something custom.'}
          action={
            activeFilters.length ? (
              <button type="button" className="btn btn-primary" onClick={clearAll}>
                {t("Clear filters")}
              </button>
            ) : (
              <Link to="/shop" className="btn btn-primary">
                {t("Browse all products")}
              </Link>
            )
          }
        />
      ) : (
        <>
          <div className="product-grid">
            {products.map((p, i) => (
              <ProductCard key={p._id} product={p} priority={i < 4} />
            ))}
          </div>
          <Pagination page={pagination.page} pages={pagination.pages} onChange={goToPage} />
        </>
      )}
      </div>

      <FilterDialog
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        categories={fixedCategory ? [] : categories}
        onApply={(f) => {
          update(f);
          setFiltersOpen(false);
        }}
      />
    </div>
  );
};

const FilterDialog = ({ open, onClose, filters, categories, onApply }) => {
  const [draft, setDraft] = useState(filters);
  useEffect(() => {
    if (open) setDraft(filters);
  }, [open, filters]);
  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 'true' : '') : e.target.value }));
  const priceError = draft.minPrice && draft.maxPrice && Number(draft.minPrice) > Number(draft.maxPrice) ? 'Minimum is above maximum' : '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Filters")}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onApply({ category: '', minPrice: '', maxPrice: '', minRating: '', featured: '' })}>
            {t("Reset")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(priceError)}
            onClick={() => onApply({ category: draft.category, minPrice: draft.minPrice, maxPrice: draft.maxPrice, minRating: draft.minRating, featured: draft.featured })}
          >
            {t("Show results")}
          </button>
        </>
      }
    >
      <div className="stack" style={{ '--stack': 'var(--space-5)' }}>
        {categories.length > 0 && (
          <Field label={t("Category")}>
            <select className="select" value={draft.category} onChange={set('category')}>
              <option value="">{t("All categories")}</option>
              {categories.map((c) => (
                <option key={c._id} value={c.slug}>
                  {t(c.name)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label" style={{ marginBottom: 6 }}>
            {t("Price (₹)")}
          </legend>
          <div className="form-grid">
            <Field label={t("Minimum")} error={priceError}>
              <input className="input" type="number" inputMode="numeric" min="0" value={draft.minPrice} onChange={set('minPrice')} placeholder="0" />
            </Field>
            <Field label={t("Maximum")}>
              <input className="input" type="number" inputMode="numeric" min="0" value={draft.maxPrice} onChange={set('maxPrice')} placeholder={t("Any")} />
            </Field>
          </div>
        </fieldset>
        <Field label={t("Rating")}>
          <select className="select" value={draft.minRating} onChange={set('minRating')}>
            <option value="">{t("Any rating")}</option>
            <option value="4">4★ and up</option>
            <option value="3">3★ and up</option>
          </select>
        </Field>
        <label className="check">
          <input type="checkbox" checked={draft.featured === 'true'} onChange={set('featured')} /> {t("Bestsellers only")}
        </label>
      </div>
    </Modal>
  );
};

export default CatalogView;
