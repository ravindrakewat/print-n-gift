import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList, useToast } from '../../components/admin/AdminUI';
import { StatusBadge } from '../../components/ui';
import { errorMessage, formatINR } from '../../utils/format';
import { t } from '../../i18n';

/** Inline stock editor: type a number, press Enter or Save. */
const StockCell = ({ product, onSaved, toast }) => {
  const [value, setValue] = useState(String(product.stockQuantity ?? 0));
  const [busy, setBusy] = useState(false);
  const dirty = value !== String(product.stockQuantity ?? 0);

  const save = async () => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) {
      toast('Stock must be a whole number, 0 or more', 'error');
      return;
    }
    setBusy(true);
    try {
      await adminService.updateAdminInventory(product._id, { stockQuantity: n });
      toast(`${product.name}: stock set to ${n}`);
      onSaved();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="row"
      style={{ gap: 6, justifyContent: 'flex-end' }}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input
        className="input input-sm"
        type="number"
        min="0"
        step="1"
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        style={{ width: 90, textAlign: 'right' }}
        aria-label={`Stock for ${product.name}`}
      />
      <button type="submit" className="btn btn-sm btn-icon btn-primary" disabled={!dirty || busy} aria-label={`Save stock for ${product.name}`}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={15} />}
      </button>
    </form>
  );
};

const AdminInventory = () => {
  const list = useAdminList(adminService.getAdminInventory, { filterKeys: ['status'], limit: 30 });
  const { query, set } = list;
  const [toast, toastNode] = useToast();

  return (
    <>
      <PageHeader title={t("Inventory")} description={t("Update stock levels quickly. Lowest stock is shown first.")} />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Name or SKU")} label={t("Search inventory")} />
        <FilterSelect label={t("Stock status")} value={query.status} onChange={(v) => set({ status: v })} options={[['', 'All stock levels'], ['OUT_OF_STOCK', 'Out of stock'], ['LOW_STOCK', 'Low stock'], ['IN_STOCK', 'In stock']]} />
      </Toolbar>
      <DataTable
        caption="Inventory"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: 'No products match' }}
        columns={[
          {
            key: 'product',
            header: 'Product',
            render: (p) => (
              <div>
                <Link to={`/admin/products/${p._id}/edit`} className="cell-title">
                  {p.name}
                </Link>
                <div className="cell-sub">
                  {p.sku}
                  {p.isActive === false ? ' · hidden' : ''}
                </div>
              </div>
            ),
          },
          { key: 'price', header: 'Price', align: 'right', hideOnMobile: true, render: (p) => formatINR(p.sellingPrice) },
          { key: 'alert', header: 'Alert at', align: 'right', hideOnMobile: true, render: (p) => p.lowStockThreshold ?? 5 },
          { key: 'status', header: 'Status', render: (p) => (p.trackInventory === false ? <span className="badge">{t("Not tracked")}</span> : <StatusBadge status={p.stockStatus} kind="stock" />) },
          { key: 'stock', header: 'In stock', align: 'right', render: (p) => <StockCell key={`${p._id}-${p.stockQuantity}`} product={p} onSaved={list.reload} toast={toast} /> },
        ]}
      />
      {toastNode}
    </>
  );
};

export default AdminInventory;
