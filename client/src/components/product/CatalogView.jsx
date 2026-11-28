import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X, SearchX } from 'lucide-react';
import { productService } from '../../services/productService';
import { useCategories } from '../../hooks/useCategories';
import ProductCard, { ProductCardSkeleton } from './ProductCard';
import { Pagination, EmptyState, ErrorState, Modal, Field } from '../ui';
import { errorMessage, formatINR } from '../../utils/format';

const SORTS = [
  ['newest', 'Newest'],
  ['popular', 'Most reviewed'],
  ['rating', 'Top rated'],
  ['priceLow', 'Price: low to high'],
  ['priceHigh', 'Price: high to low'],
];
const PAGE_SIZE = 12;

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
    <div>
      {!fixedCategory && categories.length > 0 && (
        <div className="chip-row" role="group" aria-label="Categories" style={{ marginBottom: 'var(--space-5)' }}>
          <button type="button" className="chip" aria-pressed={!filters.category} onClick={() => update({ category: '' })}>
            All
          </button>
          {categories.map((c) => (
            <button key={c._id} type="button" className="chip" aria-pressed={filters.category === c.slug} onClick={() => update({ category: c.slug })}>
              {c.name}
            </button>
          ))}
        </div>
      )}

      <div className="catalog-toolbar">
        <p className="muted text-sm" aria-live="polite">
          {loading ? 'Loading…' : `${pagination.total || 0} ${pagination.total === 1 ? 'item' : 'items'}`}
        </p>
        <div className="row" style={{ gap: 'var(--space-2)' }}>
          <button type="button" className="btn btn-sm" onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal size={15} /> Filters{activeFilters.length ? ` (${activeFilters.length})` : ''}
          </button>
          <label className="sr-only" htmlFor="catalog-sort">
            Sort by
          </label>
          <select id="catalog-sort" className="select input-sm" style={{ width: 'auto', borderRadius: 999 }} value={filters.sort} onChange={(e) => update({ sort: e.target.value === 'newest' ? '' : e.target.value })}>
            {SORTS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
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
            Clear all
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
          message={activeFilters.length ? 'Try removing a filter or two.' : 'Try another search, or browse everything we bake.'}
          action={
            activeFilters.length ? (
              <button type="button" className="btn btn-primary" onClick={clearAll}>
                Clear filters
              </button>
            ) : (
              <Link to="/shop" className="btn btn-primary">
                Browse all products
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
      title="Filters"
      footer={
        <>
          <button type="button" className="btn" onClick={() => onApply({ category: '', minPrice: '', maxPrice: '', minRating: '', featured: '' })}>
            Reset
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(priceError)}
            onClick={() => onApply({ category: draft.category, minPrice: draft.minPrice, maxPrice: draft.maxPrice, minRating: draft.minRating, featured: draft.featured })}
          >
            Show results
          </button>
        </>
      }
    >
      <div className="stack" style={{ '--stack': 'var(--space-5)' }}>
        {categories.length > 0 && (
          <Field label="Category">
            <select className="select" value={draft.category} onChange={set('category')}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c._id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label" style={{ marginBottom: 6 }}>
            Price (₹)
          </legend>
          <div className="form-grid">
            <Field label="Minimum" error={priceError}>
              <input className="input" type="number" inputMode="numeric" min="0" value={draft.minPrice} onChange={set('minPrice')} placeholder="0" />
            </Field>
            <Field label="Maximum">
              <input className="input" type="number" inputMode="numeric" min="0" value={draft.maxPrice} onChange={set('maxPrice')} placeholder="Any" />
            </Field>
          </div>
        </fieldset>
        <Field label="Rating">
          <select className="select" value={draft.minRating} onChange={set('minRating')}>
            <option value="">Any rating</option>
            <option value="4">4★ and up</option>
            <option value="3">3★ and up</option>
          </select>
        </Field>
        <label className="check">
          <input type="checkbox" checked={draft.featured === 'true'} onChange={set('featured')} /> Bestsellers only
        </label>
      </div>
    </Modal>
  );
};

export default CatalogView;
