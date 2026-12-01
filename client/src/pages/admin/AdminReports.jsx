import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, Panel, StatCard, Toolbar, DataTable } from '../../components/admin/AdminUI';
import { ErrorState, StatusBadge } from '../../components/ui';
import { errorMessage, formatINR } from '../../utils/format';
import { t } from '../../i18n';

const iso = (d) => d.toISOString().slice(0, 10);
const PRESETS = [
  ['7', 'Last 7 days'],
  ['30', 'Last 30 days'],
  ['90', 'Last 90 days'],
  ['365', 'Last 12 months'],
];

const downloadCsv = (filename, rows) => {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

const AdminReports = () => {
  const today = new Date();
  const [range, setRange] = useState({ from: iso(new Date(today.getTime() - 29 * 86400000)), to: iso(today) });
  const [sales, setSales] = useState(null);
  const [inventory, setInventory] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    setSales(null);
    try {
      const [s, i] = await Promise.all([adminService.getSalesReport(range.from, range.to), adminService.getInventoryReport()]);
      setSales(s.data);
      setInventory(i.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not build the report.'));
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  const preset = (days) => setRange({ from: iso(new Date(Date.now() - (Number(days) - 1) * 86400000)), to: iso(new Date()) });

  if (error) return <ErrorState message={error} onRetry={load} />;
  const s = sales || {};
  const loading = !sales;

  return (
    <>
      <PageHeader
        title={t("Reports")}
        description={t("Sales from placed orders, excluding cancelled, unpaid and refunded ones.")}
        actions={
          sales && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                downloadCsv(`sales-${range.from}-to-${range.to}.csv`, [
                  ['Metric', 'Value'],
                  ['From', range.from],
                  ['To', range.to],
                  ['Orders', s.totalOrders],
                  ['Gross sales', s.grossSales],
                  ['Discounts', s.discount],
                  ['Delivery charges', s.shipping],
                  ['Tax', s.tax],
                  ['Net sales', s.netSales],
                  ['Average order value', s.averageOrderValue],
                  [],
                  ['Top product', 'Units', 'Revenue'],
                  ...(s.topProducts || []).map((p) => [p.name, p.quantity, p.revenue]),
                ])
              }
            >
              <Download size={15} /> {t("Export CSV")}
            </button>
          )
        }
      />
      <Toolbar>
        <div className="chip-row" role="group" aria-label={t("Date presets")}>
          {PRESETS.map(([d, label]) => (
            <button key={d} type="button" className="chip" onClick={() => preset(d)}>
              {t(label)}
            </button>
          ))}
        </div>
        <label className="row text-sm" style={{ gap: 6 }}>
          {t("From")}
          <input className="input input-sm" type="date" value={range.from} max={range.to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} style={{ width: 'auto' }} />
        </label>
        <label className="row text-sm" style={{ gap: 6 }}>
          {t("To")}
          <input className="input input-sm" type="date" value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} style={{ width: 'auto' }} />
        </label>
      </Toolbar>

      <div className="stat-grid">
        <StatCard label={t("Net sales")} value={formatINR(s.netSales)} hint={t("What customers paid, incl. delivery & tax")} loading={loading} />
        <StatCard label={t("Orders")} value={s.totalOrders} loading={loading} />
        <StatCard label={t("Average order")} value={formatINR(s.averageOrderValue)} loading={loading} />
        <StatCard label={t("Discounts given")} value={formatINR(s.discount)} loading={loading} tone="gold" />
      </div>

      <div className="admin-grid-2">
        <Panel title={t("Top products")} padded={false}>
          <DataTable
            loading={loading}
            rows={(s.topProducts || []).map((p, i) => ({ ...p, _id: p._id || i }))}
            empty={{ title: 'No sales in this period' }}
            columns={[
              { key: 'name', header: 'Product', render: (p) => <span className="cell-title">{p.name}</span> },
              { key: 'quantity', header: 'Units', align: 'right' },
              { key: 'revenue', header: 'Revenue', align: 'right', render: (p) => <strong>{formatINR(p.revenue)}</strong> },
            ]}
          />
        </Panel>
        <div>
          <Panel title={t("Breakdown")}>
            <dl className="kv">
              <dt>{t("Gross sales")}</dt>
              <dd>{formatINR(s.grossSales)}</dd>
              <dt>{t("Discounts")}</dt>
              <dd>−{formatINR(s.discount)}</dd>
              <dt>{t("Delivery charges")}</dt>
              <dd>{formatINR(s.shipping)}</dd>
              <dt>{t("Tax")}</dt>
              <dd>{formatINR(s.tax)}</dd>
              <dt>{t("Net sales")}</dt>
              <dd>{formatINR(s.netSales)}</dd>
            </dl>
            {(s.byPaymentMethod || []).length > 0 && (
              <ul className="list-plain list-rows" style={{ marginTop: 'var(--space-4)' }}>
                {s.byPaymentMethod.map((m) => (
                  <li key={m._id}>
                    <span>{m._id === 'COD' ? 'Cash on delivery' : 'Online'}</span>
                    <span>
                      {m.orders} orders · <strong>{formatINR(m.revenue)}</strong>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={t("Stock")}>
            {inventory ? (
              <>
                <dl className="kv">
                  <dt>{t("Products")}</dt>
                  <dd>{inventory.totalProducts}</dd>
                  <dt>{t("In stock")}</dt>
                  <dd>{inventory.inStock}</dd>
                  <dt>{t("Low stock")}</dt>
                  <dd>{inventory.lowStock}</dd>
                  <dt>{t("Out of stock")}</dt>
                  <dd>{inventory.outOfStock}</dd>
                </dl>
                {inventory.topLowStock?.length > 0 && (
                  <ul className="list-plain list-rows" style={{ marginTop: 'var(--space-4)' }}>
                    {inventory.topLowStock.map((p) => (
                      <li key={p._id}>
                        <span className="truncate">{p.name}</span>
                        <span className="row" style={{ gap: 6 }}>
                          <strong>{p.stockQuantity}</strong>
                          <StatusBadge status={p.stockStatus} kind="stock" />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <div className="skeleton" style={{ height: 120 }} />
            )}
          </Panel>
        </div>
      </div>
    </>
  );
};

export default AdminReports;
