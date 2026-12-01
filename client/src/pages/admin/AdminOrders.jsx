import React from 'react';
import { Link } from 'react-router-dom';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList } from '../../components/admin/AdminUI';
import { StatusBadge } from '../../components/ui';
import { formatDateTime, formatINR } from '../../utils/format';
import { t } from '../../i18n';

const ORDER_STATUS = [
  ['', 'All statuses'],
  ['PAYMENT_PENDING', 'Awaiting payment'],
  ['PLACED', 'Placed'],
  ['CONFIRMED', 'Confirmed'],
  ['PROCESSING', 'Processing'],
  ['PACKED', 'Packed'],
  ['SHIPPED', 'Shipped'],
  ['DELIVERED', 'Delivered'],
  ['CANCELLED', 'Cancelled'],
  ['OUT_OF_STOCK_PENDING_REFUND', 'Out of stock'],
];
const PAYMENT_STATUS = [
  ['', 'All payments'],
  ['PENDING', 'Pending'],
  ['PAID', 'Paid'],
  ['FAILED', 'Failed'],
  ['REFUND_PENDING', 'Refund pending'],
  ['REFUNDED', 'Refunded'],
];

const AdminOrders = () => {
  const list = useAdminList(adminService.getAdminOrders, { filterKeys: ['orderStatus', 'paymentStatus', 'paymentMethod', 'sort'] });
  const { query, set } = list;

  return (
    <>
      <PageHeader title={t("Orders")} description={t("Search, filter and manage every order.")} />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Order number, name or phone")} label={t("Search orders")} />
        <FilterSelect label={t("Order status")} value={query.orderStatus} onChange={(v) => set({ orderStatus: v })} options={ORDER_STATUS} />
        <FilterSelect label={t("Payment status")} value={query.paymentStatus} onChange={(v) => set({ paymentStatus: v })} options={PAYMENT_STATUS} />
        <FilterSelect label={t("Payment method")} value={query.paymentMethod} onChange={(v) => set({ paymentMethod: v })} options={[['', 'All methods'], ['ONLINE', 'Online'], ['COD', 'Cash on delivery']]} />
        <FilterSelect label={t("Sort")} value={query.sort} onChange={(v) => set({ sort: v })} options={[['', 'Newest first'], ['oldest', 'Oldest first'], ['totalHigh', 'Highest total'], ['totalLow', 'Lowest total']]} />
      </Toolbar>
      <DataTable
        caption="Orders"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: 'No orders match', message: 'Try clearing the search or filters.' }}
        columns={[
          {
            key: 'order',
            header: 'Order',
            render: (o) => (
              <div>
                <Link to={`/admin/orders/${o.orderNumber}`} className="cell-title">
                  #{o.orderNumber}
                </Link>
                <div className="cell-sub">{formatDateTime(o.createdAt)}</div>
              </div>
            ),
          },
          {
            key: 'customer',
            header: 'Customer',
            render: (o) => (
              <div>
                <div>{o.shippingAddress?.fullName || (o.user ? `${o.user.firstName} ${o.user.lastName}` : '—')}</div>
                <div className="cell-sub">{o.shippingAddress?.phone || o.user?.email}</div>
              </div>
            ),
          },
          { key: 'items', header: 'Items', hideOnMobile: true, render: (o) => `${o.items?.reduce((s, i) => s + i.quantity, 0) || 0} item(s)` },
          { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.orderStatus} /> },
          {
            key: 'payment',
            header: 'Payment',
            render: (o) => (
              <span className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'inherit' }}>
                <StatusBadge status={o.paymentStatus} kind="payment" />
                <span className="cell-sub">{o.paymentMethod === 'COD' ? 'COD' : 'Online'}</span>
              </span>
            ),
          },
          { key: 'total', header: 'Total', align: 'right', render: (o) => <strong>{formatINR(o.grandTotal)}</strong> },
        ]}
      />
    </>
  );
};

export default AdminOrders;
