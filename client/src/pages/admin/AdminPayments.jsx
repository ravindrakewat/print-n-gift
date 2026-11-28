import React from 'react';
import { Link } from 'react-router-dom';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList } from '../../components/admin/AdminUI';
import { StatusBadge } from '../../components/ui';
import { formatDateTime, formatINR } from '../../utils/format';

const AdminPayments = () => {
  const list = useAdminList(adminService.getAdminPayments, { filterKeys: ['status', 'provider', 'refund'] });
  const { query, set } = list;
  return (
    <>
      <PageHeader title="Payments" description="Every payment attempt, from Razorpay and cash on delivery. Refunds are issued in the Razorpay dashboard." />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder="Razorpay order or payment ID" label="Search payments" />
        <FilterSelect label="Status" value={query.status} onChange={(v) => set({ status: v })} options={[['', 'All statuses'], ['PENDING', 'Pending'], ['PAID', 'Paid'], ['FAILED', 'Failed'], ['REFUND_PENDING', 'Refund pending'], ['REFUNDED', 'Refunded']]} />
        <FilterSelect label="Provider" value={query.provider} onChange={(v) => set({ provider: v })} options={[['', 'All methods'], ['RAZORPAY', 'Razorpay'], ['COD', 'Cash on delivery']]} />
        <FilterSelect label="Refunds" value={query.refund} onChange={(v) => set({ refund: v })} options={[['', 'All'], ['pending', 'Refund owed']]} />
      </Toolbar>
      <DataTable
        caption="Payments"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: 'No payments found' }}
        columns={[
          {
            key: 'order',
            header: 'Order',
            render: (p) => (
              <div>
                {p.order ? (
                  <Link to={`/admin/orders/${p.order.orderNumber}`} className="cell-title">
                    #{p.order.orderNumber}
                  </Link>
                ) : (
                  '—'
                )}
                <div className="cell-sub">{formatDateTime(p.createdAt)}</div>
              </div>
            ),
          },
          { key: 'customer', header: 'Customer', hideOnMobile: true, render: (p) => (p.user ? `${p.user.firstName} ${p.user.lastName}` : '—') },
          {
            key: 'ref',
            header: 'Reference',
            hideOnMobile: true,
            render: (p) => (
              <div className="text-xs" style={{ fontFamily: 'ui-monospace, monospace' }}>
                <div>{p.provider === 'COD' ? 'Cash on delivery' : p.providerOrderId}</div>
                {p.providerPaymentId && <div className="muted">{p.providerPaymentId}</div>}
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (p) => (
              <div>
                <StatusBadge status={p.status} kind="payment" />
                {p.failureReason && <div className="cell-sub">{p.failureReason}</div>}
                {p.metadata?.amountMismatch && <div className="cell-sub" style={{ color: 'var(--color-danger)' }}>Amount mismatch — check Razorpay</div>}
              </div>
            ),
          },
          {
            key: 'amount',
            header: 'Amount',
            align: 'right',
            render: (p) => (
              <div>
                <strong>{formatINR(p.amount)}</strong>
                {p.refundStatus === 'PENDING' && <div className="cell-sub">Refund {formatINR(p.refundAmount || p.amount)} owed</div>}
              </div>
            ),
          },
        ]}
      />
    </>
  );
};

export default AdminPayments;
