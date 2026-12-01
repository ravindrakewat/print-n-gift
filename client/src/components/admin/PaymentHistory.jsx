import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { IndianRupee, CalendarDays, CalendarRange, Clock, Download } from 'lucide-react';
import api from '../../services/api';
import { StatCard, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList } from './AdminUI';
import { errorMessage, formatDateTime, formatINR } from '../../utils/format';
import { t } from '../../i18n';

const METHOD = { RAZORPAY_LINK: 'Razorpay', UPI: 'UPI', CASH: 'Cash', BANK: 'Bank transfer', OTHER: 'Other' };
const PURPOSE = { ADVANCE: 'Advance', BALANCE: 'Balance', FULL: 'Full', OTHER: 'Payment' };
const STATUS_TONE = { PAID: 'success', PENDING: 'warning', CANCELLED: 'danger', EXPIRED: 'danger' };

/** "YYYY-MM-DD" for a date in India, offset by `days`. */
const istDate = (days = 0) => new Date(Date.now() + 330 * 60000 + days * 86400000).toISOString().slice(0, 10);
const monthStart = () => `${istDate().slice(0, 8)}01`;

const RANGES = [
  ['today', 'Today', () => [istDate(), istDate()]],
  ['7d', 'Last 7 days', () => [istDate(-6), istDate()]],
  ['30d', 'Last 30 days', () => [istDate(-29), istDate()]],
  ['month', 'This month', () => [monthStart(), istDate()]],
  ['all', 'All time', () => ['', '']],
];

const fetchHistory = async (params) => (await api.get('/admin/enquiry-payments', { params })).data;

/**
 * Every payment received against enquiries — Razorpay links and payments recorded by hand —
 * with today / week / month totals, a split by payment method, filters and a CSV export.
 */
const PaymentHistory = ({ toast }) => {
  const list = useAdminList(fetchHistory, { filterKeys: ['status', 'method', 'from', 'to', 'range'], limit: 25 });
  const { query, set } = list;
  const s = list.summary || {};
  const loading = list.loading;
  const [exporting, setExporting] = useState(false);
  const range = query.range || (query.from || query.to ? 'custom' : 'all');

  const pickRange = (key) => {
    const def = RANGES.find(([k]) => k === key);
    const [from, to] = def ? def[2]() : ['', ''];
    set({ range: key === 'all' ? '' : key, from, to });
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const params = Object.fromEntries(Object.entries({ status: query.status, method: query.method, from: query.from, to: query.to, search: query.search }).filter(([, v]) => v));
      const res = await api.get('/admin/enquiry-payments/export', { params, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `print-n-gift-payments-${istDate()}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      toast?.(errorMessage(err, 'Could not export payments.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const paidTotal = list.totals?.PAID;
  const pendingTotal = list.totals?.PENDING;

  return (
    <>
      <div className="stat-grid">
        <StatCard label={t("Collected today")} value={formatINR(s.today)} hint={`${s.todayCount || 0} payment${s.todayCount === 1 ? '' : 's'}`} icon={IndianRupee} tone="emerald" loading={loading} />
        <StatCard label={t("Last 7 days")} value={formatINR(s.week)} icon={CalendarDays} tone="info" loading={loading} />
        <StatCard label={t("This month")} value={formatINR(s.month)} hint={`All time ${formatINR(s.allTime)}`} icon={CalendarRange} tone="gold" loading={loading} />
        <StatCard label={t("Awaiting payment")} value={formatINR(s.pending)} hint={`${s.pendingCount || 0} open link${s.pendingCount === 1 ? '' : 's'}`} icon={Clock} tone={s.pending ? 'warning' : 'emerald'} loading={loading} />
      </div>

      <div className="chip-row enquiry-tabs" role="group" aria-label={t("Date range")}>
        {RANGES.map(([key, label]) => (
          <button key={key} type="button" className="chip" aria-pressed={range === key} onClick={() => pickRange(key)}>
            {t(label)}
          </button>
        ))}
        <label className="pay-date">
          <span>{t("From")}</span>
          <input className="input input-sm" type="date" value={query.from || ''} max={query.to || undefined} onChange={(e) => set({ from: e.target.value, range: '' })} />
        </label>
        <label className="pay-date">
          <span>{t("To")}</span>
          <input className="input input-sm" type="date" value={query.to || ''} min={query.from || undefined} onChange={(e) => set({ to: e.target.value, range: '' })} />
        </label>
      </div>

      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Enquiry, customer, phone, UTR or payment ID")} label={t("Search payments")} />
        <FilterSelect label={t("Status")} value={query.status} onChange={(v) => set({ status: v })} options={[['', 'Received'], ['PENDING', 'Awaiting payment'], ['ALL', 'All'], ['CANCELLED', 'Cancelled'], ['EXPIRED', 'Expired']]} />
        <FilterSelect label={t("Method")} value={query.method} onChange={(v) => set({ method: v })} options={[['', 'All methods'], ['RAZORPAY_LINK', 'Razorpay'], ['UPI', 'UPI'], ['CASH', 'Cash'], ['BANK', 'Bank transfer'], ['OTHER', 'Other']]} />
        <button type="button" className="btn btn-sm" onClick={exportCsv} disabled={exporting}>
          {exporting ? <span className="spinner" aria-hidden="true" /> : <Download size={15} />} Export CSV
        </button>
      </Toolbar>

      {!loading && (paidTotal || pendingTotal || list.byMethod?.length > 0) && (
        <div className="pay-breakdown">
          {paidTotal && (
            <span>
              Received <strong>{formatINR(paidTotal.amount)}</strong> ({paidTotal.count})
            </span>
          )}
          {list.byMethod?.map((m) => (
            <span key={m.method} className="chip">
              {METHOD[m.method] || m.method}: <strong>{formatINR(m.amount)}</strong>
            </span>
          ))}
          {pendingTotal && (
            <span className="muted">
              Awaiting {formatINR(pendingTotal.amount)} ({pendingTotal.count})
            </span>
          )}
        </div>
      )}

      <DataTable
        caption="Payment history"
        loading={loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: 'No payments in this period', message: 'Payments you receive through links or record by hand appear here.' }}
        columns={[
          {
            key: 'date',
            header: 'Date',
            render: (p) => (
              <div>
                <div>{formatDateTime(p.date)}</div>
                <div className="cell-sub">{p.status === 'PAID' ? 'Received' : 'Link created'}</div>
              </div>
            ),
          },
          {
            key: 'enquiry',
            header: 'Enquiry',
            render: (p) => (
              <div>
                <Link to={`/admin/enquiries/${p.enquiryNumber}`} className="cell-title">
                  {p.enquiryNumber}
                </Link>
                <div className="cell-sub">
                  {p.name} · {p.phone}
                </div>
              </div>
            ),
          },
          {
            key: 'method',
            header: 'Method',
            hideOnMobile: true,
            render: (p) => (
              <div>
                <div>
                  {t(METHOD[p.method])} · {t(PURPOSE[p.purpose])}
                </div>
                <div className="cell-sub" style={{ fontFamily: 'ui-monospace, monospace' }}>
                  {p.razorpayPaymentId || p.reference || (p.createdBy ? `by ${p.createdBy}` : '')}
                </div>
              </div>
            ),
          },
          { key: 'status', header: 'Status', render: (p) => <span className={`badge badge-${STATUS_TONE[p.status]}`}>{p.status === 'PENDING' ? 'Awaiting' : p.status.toLowerCase()}</span> },
          { key: 'amount', header: 'Amount', align: 'right', render: (p) => <strong>{formatINR(p.amount)}</strong> },
        ]}
      />
    </>
  );
};

export default PaymentHistory;
