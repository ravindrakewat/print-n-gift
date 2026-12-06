import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer, CheckCircle2 } from 'lucide-react';
import { PageHeader, Panel, StatCard, useToast } from '../../components/admin/AdminUI';
import { ErrorState, Spinner } from '../../components/ui';
import { FinalizeModal, TxnModal } from '../../components/staff/StaffModals';
import { MonthNav } from './AdminStaffDetail';
import { BalanceText } from './AdminStaff';
import { salarySheet } from '../../services/staffService';
import { errorMessage, formatINR } from '../../utils/format';
import { thisMonth, shiftMonth, monthLabel } from '../../utils/staff';
import { useT } from '../../i18n';

/**
 * Salary for a month: what each worker earned from attendance, advances and payments in the
 * month, and their running balance. "Add salary" puts the month's salary in their account;
 * "Pay" records the money given.
 */
const AdminSalary = () => {
  const { t } = useT();
  const [toast, toastNode] = useToast();
  const [month, setMonth] = useState(() => {
    // In the first days of a month the owner is usually settling last month.
    const now = thisMonth();
    return Number(new Date().getDate()) <= 7 ? shiftMonth(now, -1) : now;
  });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [finRow, setFinRow] = useState(null);
  const [payRow, setPayRow] = useState(null);

  const load = useCallback(() => {
    setError('');
    salarySheet(month)
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err, 'Could not load the salary sheet.')));
  }, [month]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  return (
    <>
      <PageHeader title="Salary" description="Salary from attendance, advances and payments — month by month." actions={<MonthNav month={month} onChange={setMonth} />} />
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? (
        <Spinner />
      ) : (
        <>
          <div className="stat-grid">
            <StatCard label="Salary for the month" value={formatINR(data.totals.earned)} hint={monthLabel(month)} />
            <StatCard label="Advance given" value={formatINR(data.totals.advance)} tone="warning" />
            <StatCard label="Salary paid" value={formatINR(data.totals.paid)} tone="info" />
            <StatCard label="Still to pay (all months)" value={formatINR(Math.max(0, data.totals.balance))} tone="danger" />
          </div>
          <Panel padded={false}>
            {data.rows.length === 0 ? (
              <p className="muted card-body">{t('No staff working in this month.')}</p>
            ) : (
              <div className="table-wrap data-table">
                <table className="table salary-table">
                  <thead>
                    <tr>
                      <th>{t('Name')}</th>
                      <th>{t('Attendance')}</th>
                      <th className="num">{t('Salary for the month')}</th>
                      <th className="num">{t('Advance')}</th>
                      <th className="num">{t('Paid')}</th>
                      <th className="num">{t('Balance')}</th>
                      <th>
                        <span className="sr-only">{t('Actions')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.staff._id}>
                        <td data-label={t('Name')}>
                          <Link to={`/admin/staff/${r.staff._id}`} className="cell-title">
                            {r.staff.name}
                          </Link>
                          <div className="text-xs muted">{r.staff.salary ? `${formatINR(r.staff.salary)} ${t(r.staff.payType === 'DAILY' ? '/ day' : '/ month')}` : t('Pay not set')}</div>
                        </td>
                        <td data-label={t('Attendance')} className="text-sm">
                          {t('P {p} · A {a} · H {h} · L {l}', { p: r.calc.present, a: r.calc.absent, h: r.calc.half, l: r.calc.leave })}
                          {r.calc.unmarked > 0 && <div className="text-xs muted">{t('{count} not marked', { count: r.calc.unmarked })}</div>}
                        </td>
                        <td data-label={t('Salary for the month')} className="num">
                          {r.salaryTxn ? (
                            <span>
                              <strong>{formatINR(r.salaryTxn.amount)}</strong>
                              <div className="text-xs text-success">
                                <CheckCircle2 size={12} aria-hidden="true" /> {t('Added')}
                              </div>
                            </span>
                          ) : (
                            <span>
                              {formatINR(r.calc.gross)}
                              <div className="text-xs muted">{t('Not added yet')}</div>
                            </span>
                          )}
                        </td>
                        <td data-label={t('Advance')} className="num">{r.advance ? formatINR(r.advance) : '—'}</td>
                        <td data-label={t('Paid')} className="num">{r.paid ? formatINR(r.paid) : '—'}</td>
                        <td data-label={t('Balance')} className="num">
                          <BalanceText value={r.balance} />
                        </td>
                        <td className="salary-actions">
                          {!r.salaryTxn && (
                            <button type="button" className="btn btn-sm" onClick={() => setFinRow(r)} disabled={!r.calc.gross}>
                              {t('Add salary')}
                            </button>
                          )}
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => setPayRow(r)}>
                            {t('Pay')}
                          </button>
                          <Link to={`/admin/staff/${r.staff._id}/slip/${month}`} className="btn btn-sm btn-ghost btn-icon" aria-label={t('Salary slip')} title={t('Salary slip')}>
                            <Printer size={15} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <p className="text-xs muted" style={{ marginTop: 'var(--space-3)' }}>
            {t('Balance = salary added + bonus − advance − deductions − paid, over all months. Orange means advance still to be recovered.')}
          </p>
        </>
      )}
      <FinalizeModal
        open={Boolean(finRow)}
        row={finRow}
        month={month}
        onClose={() => setFinRow(null)}
        onSaved={() => {
          setFinRow(null);
          toast('Salary added');
          load();
        }}
      />
      <TxnModal
        open={Boolean(payRow)}
        staff={payRow?.staff}
        type="PAYMENT"
        month={month}
        onClose={() => setPayRow(null)}
        onSaved={() => {
          setPayRow(null);
          toast('Entry added');
          load();
        }}
      />
      {toastNode}
    </>
  );
};

export default AdminSalary;
