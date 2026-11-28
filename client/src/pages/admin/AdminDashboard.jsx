import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IndianRupee, ShoppingBag, Clock, RotateCcw, AlertTriangle, Users, Package, Plus } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, StatCard, Panel, DataTable } from '../../components/admin/AdminUI';
import RevenueChart from '../../components/admin/RevenueChart';
import { ErrorState, StatusBadge } from '../../components/ui';
import { errorMessage, formatDate, formatINR } from '../../utils/format';

const PERIODS = [
  ['7d', '7 days', 7],
  ['30d', '30 days', 30],
  ['90d', '90 days', 90],
];

const AdminDashboard = () => {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState('30d');
  const [trend, setTrend] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminService.getDashboardMetrics();
      setMetrics(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load the dashboard.'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setTrend(null);
    adminService
      .getRevenueTrend(period)
      .then((res) => setTrend(res.data || []))
      .catch(() => setTrend([]));
  }, [period]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  const m = metrics || {};
  const loading = !metrics;
  const days = PERIODS.find(([p]) => p === period)[2];
  const periodTotal = (trend || []).reduce((s, d) => s + d.revenue, 0);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="How the store is doing today."
        actions={
          <Link to="/admin/products/new" className="btn btn-primary btn-sm">
            <Plus size={16} /> Add product
          </Link>
        }
      />

      <div className="stat-grid">
        <StatCard label="Revenue (all time)" value={formatINR(m.totalRevenue)} hint="Placed orders, excluding cancelled and refunded" icon={IndianRupee} loading={loading} to="/admin/reports" />
        <StatCard label="Orders" value={m.totalOrders?.toLocaleString('en-IN')} hint={`${m.pendingOrders ?? 0} to fulfil`} icon={ShoppingBag} loading={loading} to="/admin/orders" />
        <StatCard label="Awaiting payment" value={m.awaitingPayment} hint="Unpaid online orders" icon={Clock} tone="warning" loading={loading} to="/admin/orders?orderStatus=PAYMENT_PENDING" />
        <StatCard label="Refunds pending" value={m.refundsPending} hint="Refund in Razorpay, then mark refunded" icon={RotateCcw} tone={m.refundsPending ? 'danger' : 'info'} loading={loading} to="/admin/orders?paymentStatus=REFUND_PENDING" />
        <StatCard label="Low / out of stock" value={m.lowStockProducts} hint={`${m.totalProducts ?? 0} active products`} icon={AlertTriangle} tone={m.lowStockProducts ? 'warning' : 'emerald'} loading={loading} to="/admin/inventory?status=LOW_STOCK" />
        <StatCard label="Customers" value={m.totalCustomers?.toLocaleString('en-IN')} icon={Users} tone="gold" loading={loading} to="/admin/customers" />
      </div>

      <div className="admin-grid-2">
        <div>
          <Panel
            title="Revenue"
            actions={
              <div className="chip-row" role="group" aria-label="Period">
                {PERIODS.map(([p, label]) => (
                  <button key={p} type="button" className="chip" style={{ minHeight: 30, fontSize: 12 }} aria-pressed={period === p} onClick={() => setPeriod(p)}>
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            <p className="text-sm muted" style={{ marginBottom: 'var(--space-3)' }}>
              {trend ? (
                <>
                  <strong style={{ color: 'var(--ink-900)', fontSize: 'var(--text-xl)' }}>{formatINR(periodTotal)}</strong> in the last {days} days
                </>
              ) : (
                'Loading…'
              )}
            </p>
            {trend ? <RevenueChart data={trend} days={days} /> : <div className="skeleton" style={{ height: 240 }} />}
          </Panel>

          <Panel title="Recent orders" actions={<Link to="/admin/orders" className="link text-sm">View all</Link>} padded={false}>
            <DataTable
              loading={loading}
              rows={m.recentOrders || []}
              empty={{ title: 'No orders yet' }}
              columns={[
                {
                  key: 'order',
                  header: 'Order',
                  render: (o) => (
                    <div>
                      <Link to={`/admin/orders/${o.orderNumber}`} className="cell-title">
                        #{o.orderNumber}
                      </Link>
                      <div className="cell-sub">
                        {o.user ? `${o.user.firstName} ${o.user.lastName}` : o.shippingAddress?.fullName} · {formatDate(o.createdAt)}
                      </div>
                    </div>
                  ),
                },
                { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.orderStatus} /> },
                { key: 'payment', header: 'Payment', render: (o) => <StatusBadge status={o.paymentStatus} kind="payment" />, hideOnMobile: true },
                { key: 'total', header: 'Total', align: 'right', render: (o) => <strong>{formatINR(o.grandTotal)}</strong> },
              ]}
            />
          </Panel>
        </div>

        <Panel title="Stock alerts" actions={<Link to="/admin/inventory" className="link text-sm">Inventory</Link>}>
          {loading ? (
            <div className="skeleton" style={{ height: 160 }} />
          ) : !m.lowStockAlerts?.length ? (
            <p className="muted text-sm">All products are well stocked.</p>
          ) : (
            <ul className="list-plain list-rows">
              {m.lowStockAlerts.map((p) => (
                <li key={p._id}>
                  <span className="cell-main">
                    <Package size={16} className="muted" aria-hidden="true" />
                    <span>
                      <span className="cell-title">{p.name}</span>
                      <span className="cell-sub" style={{ display: 'block' }}>
                        {p.sku}
                      </span>
                    </span>
                  </span>
                  <span className="row" style={{ gap: 8 }}>
                    <strong>{p.stockQuantity}</strong>
                    <StatusBadge status={p.stockStatus} kind="stock" />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
};

export default AdminDashboard;
