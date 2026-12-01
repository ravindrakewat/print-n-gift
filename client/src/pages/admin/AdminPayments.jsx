import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PaymentHistory from '../../components/admin/PaymentHistory';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList, useToast } from '../../components/admin/AdminUI';
import { StatusBadge } from '../../components/ui';
import { formatDateTime, formatINR } from '../../utils/format';
import { t } from '../../i18n';

/** Legacy online-checkout payments (orders placed before enquiries replaced checkout). */
const OrderPayments = () => {
  const list = useAdminList(adminService.getAdminPayments, { filterKeys: ['status', 'provider', 'refund'] });
  const { query, set } = list;
  return (
    <>
      <p className="text-sm muted" style={{ marginBottom: 'var(--space-3)' }}>{t("Payments from the old online checkout. Refunds are issued in the Razorpay dashboard.")}</p>
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Razorpay order or payment ID")} label={t("Search payments")} />
        <FilterSelect label={t("Status")} value={query.status} onChange={(v) => set({ status: v })} options={[['', 'All statuses'], ['PENDING', 'Pending'], ['PAID', 'Paid'], ['FAILED', 'Failed'], ['REFUND_PENDING', 'Refund pending'], ['REFUNDED', 'Refunded']]} />
        <FilterSelect label={t("Provider")} value={query.provider} onChange={(v) => set({ provider: v })} options={[['', 'All methods'], ['RAZORPAY', 'Razorpay'], ['COD', 'Cash on delivery']]} />
        <FilterSelect label={t("Refunds")} value={query.refund} onChange={(v) => set({ refund: v })} options={[['', 'All'], ['pending', 'Refund owed']]} />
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
                {p.metadata?.amountMismatch && <div className="cell-sub" style={{ color: 'var(--color-danger)' }}>{t("Amount mismatch — check Razorpay")}</div>}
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

const AdminPayments = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'orders' ? 'orders' : 'enquiries';
  const [toast, toastNode] = useToast();
  return (
    <>
      {toastNode}
      <PageHeader title={t("Payments")} description={t("Money received — today, this week, this month — and where it came from.")} />
      <div className="chip-row" role="tablist" aria-label={t("Payment type")} style={{ marginBottom: 'var(--space-4)' }}>
        <button type="button" role="tab" className="chip" aria-pressed={tab === 'enquiries'} aria-selected={tab === 'enquiries'} onClick={() => setParams({})}>
          {t("Enquiry payments")}
        </button>
        <button type="button" role="tab" className="chip" aria-pressed={tab === 'orders'} aria-selected={tab === 'orders'} onClick={() => setParams({ tab: 'orders' })}>
          {t("Online orders (old checkout)")}
        </button>
      </div>
      {tab === 'orders' ? <OrderPayments /> : <PaymentHistory toast={toast} />}
    </>
  );
};

export default AdminPayments;
