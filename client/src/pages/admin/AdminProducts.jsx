import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Eye, EyeOff, ExternalLink, Trash2 } from 'lucide-react';
import adminService from '../../services/adminService';
import { productService } from '../../services/productService';
import { useCategories } from '../../hooks/useCategories';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList, useToast } from '../../components/admin/AdminUI';
import { StatusBadge, ConfirmDialog } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { isOwner } from '../../utils/permissions';
import { errorMessage, formatINR } from '../../utils/format';
import { t } from '../../i18n';

const AdminProducts = () => {
  const list = useAdminList(adminService.getAdminProducts, { filterKeys: ['category', 'status', 'stockStatus', 'sort'] });
  const { query, set } = list;
  const { categories } = useCategories();
  const [busyId, setBusyId] = useState('');
  const [toast, toastNode] = useToast();
  const { user } = useAuth();
  const canDelete = isOwner(user);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const toggle = async (p) => {
    setBusyId(p._id);
    try {
      await productService.setProductStatus(p._id, !p.isActive);
      toast(p.isActive ? `${p.name} hidden from the store` : `${p.name} is now visible`);
      await list.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId('');
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await productService.deleteProduct(deleting._id);
      toast(`${deleting.name} deleted`);
      setDeleting(null);
      // Last row on a later page gone: step back a page instead of showing an empty one.
      if ((list.rows || []).length === 1 && Number(query.page) > 1) set({ page: Number(query.page) - 1 });
      else await list.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("Products")}
        description={t("Everything in your catalogue.")}
        actions={
          <Link to="/admin/products/new" className="btn btn-primary btn-sm">
            <Plus size={16} /> {t("Add product")}
          </Link>
        }
      />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Name, SKU or slug")} label={t("Search products")} />
        <FilterSelect label={t("Category")} value={query.category} onChange={(v) => set({ category: v })} options={[['', 'All categories'], ...categories.map((c) => [c._id, c.name])]} />
        <FilterSelect label={t("Visibility")} value={query.status} onChange={(v) => set({ status: v })} options={[['', 'Visible & hidden'], ['active', 'Visible'], ['inactive', 'Hidden']]} />
        <FilterSelect label={t("Stock")} value={query.stockStatus} onChange={(v) => set({ stockStatus: v })} options={[['', 'Any stock'], ['IN_STOCK', 'In stock'], ['LOW_STOCK', 'Low stock'], ['OUT_OF_STOCK', 'Out of stock']]} />
        <FilterSelect label={t("Sort")} value={query.sort} onChange={(v) => set({ sort: v })} options={[['', 'Newest'], ['name', 'Name A–Z'], ['priceLow', 'Price ↑'], ['priceHigh', 'Price ↓'], ['stockLow', 'Lowest stock']]} />
      </Toolbar>
      <DataTable
        caption="Products"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{
          title: 'No products found',
          message: 'Try another search, or add your first product.',
          action: (
            <Link to="/admin/products/new" className="btn btn-primary">
              {t("Add product")}
            </Link>
          ),
        }}
        columns={[
          {
            key: 'product',
            header: 'Product',
            render: (p) => (
              <div className="cell-main">
                <img className="cell-thumb" src={p.thumbnail || p.images?.[0]?.url || '/images/placeholder.svg'} alt="" loading="lazy" width="44" height="44" />
                <div style={{ minWidth: 0 }}>
                  <Link to={`/admin/products/${p._id}/edit`} className="cell-title">
                    {p.name}
                  </Link>
                  <div className="cell-sub">
                    {p.sku} · {p.category?.name || 'No category'}
                  </div>
                </div>
              </div>
            ),
          },
          {
            key: 'price',
            header: 'Price',
            align: 'right',
            render: (p) => (
              <div>
                <strong>{formatINR(p.sellingPrice)}</strong>
                {p.mrp > p.sellingPrice && <div className="cell-sub" style={{ textDecoration: 'line-through' }}>{formatINR(p.mrp)}</div>}
              </div>
            ),
          },
          {
            key: 'stock',
            header: 'Stock',
            render: (p) => (
              <span className="row" style={{ gap: 6, justifyContent: 'inherit' }}>
                {p.trackInventory === false ? <span className="cell-sub">{t("Not tracked")}</span> : <strong>{p.stockQuantity}</strong>}
                <StatusBadge status={p.stockStatus} kind="stock" />
              </span>
            ),
          },
          {
            key: 'visibility',
            header: 'Visibility',
            render: (p) => (
              <span className="row" style={{ gap: 6, justifyContent: 'inherit' }}>
                <span className={`badge ${p.isActive ? 'badge-success' : ''}`}>{p.isActive ? 'Visible' : 'Hidden'}</span>
                {p.isFeatured && <span className="badge badge-gold">{t("Bestseller")}</span>}
              </span>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (p) => (
              <div className="cell-actions">
                <Link to={`/admin/products/${p._id}/edit`} className="btn btn-ghost btn-sm btn-icon" aria-label={`Edit ${p.name}`} title={t("Edit")}>
                  <Pencil size={16} />
                </Link>
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => toggle(p)} disabled={busyId === p._id} aria-label={p.isActive ? `Hide ${p.name}` : `Show ${p.name}`} title={p.isActive ? 'Hide from store' : 'Show in store'}>
                  {busyId === p._id ? <span className="spinner" aria-hidden="true" /> : p.isActive ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
                {p.isActive && (
                  <a href={`/product/${p.slug}`} target="_blank" rel="noopener" className="btn btn-ghost btn-sm btn-icon" aria-label={`View ${p.name} in store`} title={t("View in store")}>
                    <ExternalLink size={16} />
                  </a>
                )}
                {canDelete && (
                  <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setDeleting(p)} aria-label={`Delete ${p.name}`} title={t("Delete")}>
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("Delete this product?")}
        message={deleting ? `"${deleting.name}" ${t("will be removed permanently, with its reviews. Old orders, bills and enquiries keep their copy. To only take it off the store, use Hide instead.")}` : ''}
        confirmLabel={t("Delete")}
        tone="danger"
        busy={deleteBusy}
        onConfirm={remove}
        onCancel={() => !deleteBusy && setDeleting(null)}
      />
      {toastNode}
    </>
  );
};

export default AdminProducts;
