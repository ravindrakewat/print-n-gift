import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList, useToast } from '../../components/admin/AdminUI';
import { ReceiptButtons } from '../../components/billing/BillingExtras';
import { listBillPayments, exportPaymentsCsv } from '../../services/billingService';
import { errorMessage, formatDate, formatDateTime, formatINR } from '../../utils/format';
import { PAY_METHODS, METHOD_LABEL, fyOf, todayKey } from '../../utils/billing';
import { useT, t as translateNow } from '../../i18n';

const rangeOptions = () => {
  const today = todayKey();
  const [y, m] = today.split('-').map(Number);
  const monthStart = `${y}-${String(m).padStart(2, '0')}-01`;
  const fy = fyOf(today);
  const lastFy = fyOf(`${Number(fy.from.slice(0, 4)) - 1}-06-01`);
  return [
    ['', 'All dates', '', ''],
    ['today', 'Today', today, today],
    ['month', 'This month', monthStart, today],
    ['fy', translateNow('This financial year ({label})', { label: fy.label }), fy.from, fy.to],
    ['last-fy', translateNow('Last financial year ({label})', { label: lastFy.label }), lastFy.from, lastFy.to],
  ];
};

/**
 * Every payment received on bills and customer accounts: when, how much, how (cash, UPI,
 * online with UPI ID / card), receipt number, which bills it paid, and who recorded it.
 */
const AdminBillPayments = () => {
  const { t } = useT();
  const [toast, toastNode] = useToast();
  const list = useAdminList(listBillPayments, { filterKeys: ['method', 'status', 'from', 'to'], limit: 25 });
  const { query, set } = list;
  const [exporting, setExporting] = useState(false);
  const ranges = rangeOptions();
  const currentRange = ranges.find(([, , from, to]) => from === (query.from || '') && to === (query.to || ''))?.[0] ?? 'custom';
  const totals = list.totals;

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { page, limit, ...params } = query; // eslint-disable-line no-unused-vars
      await exportPaymentsCsv(Object.fromEntries(Object.entries(params).filter(([, v]) => v)));
    } catch (err) {
      toast(errorMessage(err, 'Could not download the file.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Payments received"
        description="Every payment on bills and customer accounts — date, method, UPI / card details, receipt and who recorded it."
        actions={
          <button type="button" className="btn btn-sm" onClick={exportCsv} disabled={exporting}>
            <Download size={15} /> {t('Export (Excel)')}
          </button>
        }
      />

      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder="Receipt, UTR, Razorpay ID, bill, customer or mobile" label="Search payments" />
        <FilterSelect label={t('Method')} value={query.method} onChange={(v) => set({ method: v })} options={[['', 'All methods'], ...PAY_METHODS]} />
        <FilterSelect label={t('Status')} value={query.status} onChange={(v) => set({ status: v })} options={[['', 'Received'], ['VOID', 'Removed'], ['ALL', 'All']]} />
        <select
          className="select input-sm admin-filter"
          aria-label={t('Dates')}
          value={currentRange}
          onChange={(e) => {
            const r = ranges.find(([k]) => k === e.target.value);
            if (r) set({ from: r[2], to: r[3] });
          }}
        >
          {ranges.map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
          {currentRange === 'custom' && <option value="custom">{t('Custom dates')}</option>}
        </select>
        <input className="input input-sm bill-date-filter" type="date" aria-label={t('From')} value={query.from || ''} onChange={(e) => set({ from: e.target.value })} />
        <input className="input input-sm bill-date-filter" type="date" aria-label={t('To')} value={query.to || ''} onChange={(e) => set({ to: e.target.value })} />
      </Toolbar>

      {totals && totals.count > 0 && (
        <p className="bill-list-totals text-sm">
          <span>{t('{count} payments', { count: totals.count })}</span>
          <span>
            {t('Total')}: <strong>{formatINR(totals.amount)}</strong>
          </span>
          {totals.byMethod.map((m) => (
            <span key={m.method}>
              {t(METHOD_LABEL[m.method] || m.method)}: <strong>{formatINR(m.amount)}</strong>
            </span>
          ))}
          {totals.fees > 0 && (
            <span>
              {t('Razorpay fees')}: <strong>{formatINR(totals.fees)}</strong> · {t('Net')}: <strong>{formatINR(totals.net)}</strong>
            </span>
          )}
        </p>
      )}

      <DataTable
        caption="Payments received"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: 'No payments found', message: 'Payments recorded on bills, customer accounts and online payments show here.' }}
        columns={[
          {
            key: 'date',
            header: 'Date',
            render: (p) => (
              <div>
                <strong>{formatDate(p.date)}</strong>
                <div className="text-xs muted">{p.receiptNumber}</div>
              </div>
            ),
          },
          {
            key: 'party',
            header: 'Customer',
            render: (p) =>
              p.party ? (
                <div>
                  <Link to={`/admin/parties/${p.party._id}`}>{p.party.firmName || p.party.name}</Link>
                  {p.party.phone && <div className="text-xs muted">{p.party.phone}</div>}
                </div>
              ) : (
                '—'
              ),
          },
          {
            key: 'amount',
            header: 'Amount',
            align: 'right',
            render: (p) => (
              <div>
                <strong className={p.status === 'VOID' ? 'text-muted-strike' : ''}>{formatINR(p.amount)}</strong>
                {p.gateway?.fee > 0 && <div className="text-xs muted">{t('Fee {amount}', { amount: formatINR(p.gateway.fee) })}</div>}
              </div>
            ),
          },
          {
            key: 'method',
            header: 'Paid by',
            render: (p) => (
              <div>
                <span>{t(p.paidVia)}</span>
                {p.reference && <div className="text-xs muted">{p.reference}</div>}
              </div>
            ),
          },
          {
            key: 'bills',
            header: 'For',
            render: (p) => (
              <div className="text-sm">
                {p.status === 'VOID' ? (
                  <span className="badge badge-danger">{t('Removed')}</span>
                ) : (
                  <>
                    {(p.allocations || []).map((a) => (
                      <div key={String(a.bill)}>
                        <Link to={`/admin/bills/${a.bill}`}>{a.billNumber}</Link> <span className="text-xs muted">{formatINR(a.amount)}</span>
                      </div>
                    ))}
                    {p.unallocated > 0 && <div className="text-xs muted">{t('{amount} advance', { amount: formatINR(p.unallocated) })}</div>}
                  </>
                )}
              </div>
            ),
          },
          {
            key: 'by',
            header: 'Recorded',
            render: (p) => (
              <div className="text-xs muted">
                {p.createdBy || '—'}
                <div>{formatDateTime(p.createdAt)}</div>
              </div>
            ),
          },
          { key: 'receipt', header: 'Receipt', render: (p) => <ReceiptButtons payment={p} party={p.party} toast={toast} /> },
        ]}
      />
      {toastNode}
    </>
  );
};

export default AdminBillPayments;
