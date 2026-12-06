import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Download, IndianRupee, Receipt, Wallet, CalendarRange, AlarmClock } from 'lucide-react';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, StatCard, useAdminList, useToast, Panel } from '../../components/admin/AdminUI';
import { useAuth } from '../../context/AuthContext';
import { can } from '../../utils/permissions';
import { billingSummary, listBills, exportBillsCsv } from '../../services/billingService';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { PAYMENT_STATUS, fyOf, todayKey, isOverdue } from '../../utils/billing';
import { useT, t as translateNow } from '../../i18n';

export const BillStatus = ({ bill }) => {
  const { t } = useT();
  const [label, tone] = PAYMENT_STATUS[bill.status === 'CANCELLED' ? 'CANCELLED' : bill.paymentStatus] || ['—', 'info'];
  return (
    <>
      <span className={`badge badge-${tone}`}>{t(label)}</span>
      {isOverdue(bill) && <span className="badge badge-danger bill-overdue">{t('Overdue')}</span>}
    </>
  );
};

/** Quick date ranges for the filters. */
const rangeOptions = () => {
  const today = todayKey();
  const [y, m] = today.split('-').map(Number);
  const monthStart = `${y}-${String(m).padStart(2, '0')}-01`;
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const prevStart = prev.toISOString().slice(0, 10);
  const prevEnd = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
  const fy = fyOf(today);
  const lastFy = fyOf(`${Number(fy.from.slice(0, 4)) - 1}-06-01`);
  return [
    ['', 'All dates', '', ''],
    ['month', 'This month', monthStart, today],
    ['last-month', 'Last month', prevStart, prevEnd],
    ['fy', translateNow('This financial year ({label})', { label: fy.label }), fy.from, fy.to],
    ['last-fy', translateNow('Last financial year ({label})', { label: lastFy.label }), lastFy.from, lastFy.to],
  ];
};

const AdminBills = () => {
  const { t } = useT();
  const { user } = useAuth();
  const manage = can(user, 'billing.manage'); // money totals and exports
  const [toast, toastNode] = useToast();
  const list = useAdminList(listBills, { filterKeys: ['status', 'gst', 'from', 'to'] });
  const { query, set } = list;
  const [summary, setSummary] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!manage) return;
    billingSummary()
      .then((r) => setSummary(r.data))
      .catch(() => setSummary({}));
  }, [manage]);

  const ranges = rangeOptions();
  const currentRange = ranges.find(([, , from, to]) => from === (query.from || '') && to === (query.to || ''))?.[0] ?? 'custom';

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { page, limit, ...params } = query; // eslint-disable-line no-unused-vars
      await exportBillsCsv(Object.fromEntries(Object.entries(params).filter(([, v]) => v)));
    } catch (err) {
      toast(errorMessage(err, 'Could not download the file.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const totals = list.totals;
  const gst = list.summary?.gst || [];

  return (
    <>
      <PageHeader
        title="Bills"
        description="GST and non-GST bills for gifts and hoardings. Share on WhatsApp, print or download as PDF."
        actions={
          <>
            {manage && (
              <button type="button" className="btn btn-sm" onClick={exportCsv} disabled={exporting}>
                <Download size={15} /> {t('Export for CA (Excel)')}
              </button>
            )}
            <Link to="/admin/bills/new" className="btn btn-sm btn-primary">
              <Plus size={16} /> {t('New bill')}
            </Link>
          </>
        }
      />

      {manage && (
      <div className="stat-grid">
        <StatCard label="Billed this month" value={formatINR(summary?.monthBilled)} hint={summary ? t('{count} bills', { count: summary.monthBills || 0 }) : undefined} icon={Receipt} loading={!summary} />
        <StatCard label="Received this month" value={formatINR(summary?.monthReceived)} icon={IndianRupee} tone="gold" loading={!summary} />
        <StatCard label="To collect (all customers)" value={formatINR(summary?.receivable)} hint={summary ? t('{count} customers with dues', { count: summary.partiesWithDues || 0 }) : undefined} icon={Wallet} tone="danger" to="/admin/parties?dues=1" loading={!summary} />
        {summary?.overdueBills > 0 && (
          <StatCard label="Overdue (past due date)" value={formatINR(summary.overdueAmount)} hint={t('{count} bills', { count: summary.overdueBills })} icon={AlarmClock} tone="danger" to="/admin/bills?status=OVERDUE" />
        )}
        <StatCard label="Billed this financial year" value={formatINR(summary?.yearBilled)} hint={summary?.financialYear ? `FY ${summary.financialYear}` : undefined} icon={CalendarRange} tone="info" loading={!summary} />
      </div>
      )}

      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder="Bill no., customer or mobile" label="Search bills" />
        <FilterSelect
          label={t('Status')}
          value={query.status}
          onChange={(v) => set({ status: v })}
          options={[['', 'All bills'], ['DUE', 'Not fully paid'], ['OVERDUE', 'Overdue'], ['UNPAID', 'Unpaid'], ['PARTIAL', 'Part paid'], ['PAID', 'Paid'], ['CANCELLED', 'Cancelled']]}
        />
        <FilterSelect label={t('GST')} value={query.gst} onChange={(v) => set({ gst: v })} options={[['', 'GST and non-GST'], ['yes', 'GST bills'], ['no', 'Without GST']]} />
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
          <span>{t('{count} bills', { count: totals.count })}</span>
          <span>
            {t('Total')}: <strong>{formatINR(totals.billed)}</strong>
          </span>
          <span>
            {t('Received')}: <strong>{formatINR(totals.paid)}</strong>
          </span>
          <span>
            {t('Due')}: <strong className={totals.due > 0 ? 'text-danger' : ''}>{formatINR(totals.due)}</strong>
          </span>
          {totals.tax > 0 && (
            <span>
              GST: <strong>{formatINR(totals.tax)}</strong>
            </span>
          )}
        </p>
      )}

      <DataTable
        caption="Bills"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{
          title: 'No bills yet',
          message: 'Make your first bill — for a walk-in customer, an enquiry or a regular account.',
          action: (
            <Link to="/admin/bills/new" className="btn btn-primary btn-sm">
              <Plus size={16} /> {t('New bill')}
            </Link>
          ),
        }}
        columns={[
          {
            key: 'billNumber',
            header: 'Bill',
            render: (b) => (
              <div>
                <Link to={`/admin/bills/${b._id}`} className="cell-title">
                  {b.billNumber}
                </Link>
                <div className="text-xs muted">
                  {formatDate(b.billDate)} · {b.gst ? t('GST') : t('Without GST')}
                </div>
              </div>
            ),
          },
          {
            key: 'party',
            header: 'Customer',
            render: (b) => (
              <div>
                <Link to={`/admin/parties/${b.party}`}>{b.partySnapshot?.firmName || b.partySnapshot?.name}</Link>
                {b.partySnapshot?.phone && <div className="text-xs muted">{b.partySnapshot.phone}</div>}
              </div>
            ),
          },
          { key: 'grandTotal', header: 'Total', align: 'right', render: (b) => <strong>{formatINR(b.grandTotal)}</strong> },
          { key: 'balance', header: 'Balance', align: 'right', render: (b) => (b.status === 'CANCELLED' ? '—' : <span className={b.balance > 0 ? 'text-danger' : ''}>{formatINR(b.balance)}</span>) },
          { key: 'status', header: 'Status', render: (b) => <BillStatus bill={b} /> },
        ]}
      />

      {gst.length > 0 && (
        <div style={{ marginTop: 'var(--space-6)' }}>
          <Panel title="GST summary (for the bills above)" padded={false}>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('GST rate')}</th>
                    <th className="num">{t('Taxable value')}</th>
                    <th className="num">CGST</th>
                    <th className="num">SGST</th>
                    <th className="num">IGST</th>
                    <th className="num">{t('Total GST')}</th>
                  </tr>
                </thead>
                <tbody>
                  {gst.map((g) => (
                    <tr key={g.rate}>
                      <td>{g.rate}%</td>
                      <td className="num">{formatINR(g.taxable)}</td>
                      <td className="num">{formatINR(g.cgst)}</td>
                      <td className="num">{formatINR(g.sgst)}</td>
                      <td className="num">{formatINR(g.igst)}</td>
                      <td className="num">
                        <strong>{formatINR(g.cgst + g.sgst + g.igst)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
      {toastNode}
    </>
  );
};

export default AdminBills;
