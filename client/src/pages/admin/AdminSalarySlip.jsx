import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Printer, ChevronLeft } from 'lucide-react';
import { ErrorState, Spinner } from '../../components/ui';
import { SalaryCalc } from '../../components/staff/StaffModals';
import { MonthNav } from './AdminStaffDetail';
import { salarySlip } from '../../services/staffService';
import adminService from '../../services/adminService';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { ROLE_LABEL } from '../../utils/permissions';
import { ATT, TXN, monthLabel } from '../../utils/staff';
import { useT } from '../../i18n';
import { brandOf } from '../../config/brand';

/** Printable salary slip for one worker and month. */
const AdminSalarySlip = () => {
  const { id, month } = useParams();
  const navigate = useNavigate();
  const { t } = useT();
  const [slip, setSlip] = useState(null);
  const [store, setStore] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    setSlip(null);
    setError('');
    Promise.all([salarySlip(id, month), adminService.getAdminSettings().catch(() => ({ data: {} }))])
      .then(([s, st]) => {
        setSlip(s.data);
        setStore(st.data || {});
      })
      .catch((err) => setError(errorMessage(err, 'Could not load the slip.')));
  }, [id, month]);

  if (error) return <ErrorState message={error} />;
  if (!slip) return <Spinner />;
  const s = slip.staff;
  const marks = Object.values(slip.attendance);
  const count = (k) => marks.filter((m) => m === k).length;
  const others = slip.txns.filter((x) => x.type !== 'SALARY');

  return (
    <div className="slip-page">
      <div className="slip-bar no-print">
        <Link to={`/admin/staff/${id}`} className="btn btn-sm btn-ghost">
          <ChevronLeft size={15} /> {s.name}
        </Link>
        <MonthNav month={month} onChange={(m) => navigate(`/admin/staff/${id}/slip/${m}`, { replace: true })} />
        <button type="button" className="btn btn-sm btn-primary" onClick={() => window.print()}>
          <Printer size={15} /> {t('Print')}
        </button>
      </div>

      <article className="slip">
        <header className="slip-head">
          <div>
            <h1>{brandOf(store.storeName)}</h1>
            {store.supportPhone && <p className="text-sm muted">{store.supportPhone}</p>}
          </div>
          <div className="slip-title">
            <strong>{t('Salary slip')}</strong>
            <span>{monthLabel(month)}</span>
          </div>
        </header>

        <dl className="slip-who text-sm">
          <div>
            <dt>{t('Name')}</dt>
            <dd>{s.name}</dd>
          </div>
          <div>
            <dt>{t('Work')}</dt>
            <dd>
              {t(ROLE_LABEL[s.staffRole] || s.staffRole)}
              {s.designation ? ` · ${s.designation}` : ''}
            </dd>
          </div>
          <div>
            <dt>{t('Mobile')}</dt>
            <dd>{s.phone || '—'}</dd>
          </div>
          <div>
            <dt>{t('Joining date')}</dt>
            <dd>{s.joinDate ? formatDate(s.joinDate) : '—'}</dd>
          </div>
        </dl>

        <h2 className="slip-h">{t('Attendance')}</h2>
        <div className="slip-days">
          {slip.days.map((d) => {
            const m = slip.attendance[d];
            return (
              <span key={d} className={m ? `is-${ATT[m].tone}` : ''}>
                <small>{Number(d.slice(8))}</small>
                {m ? t(ATT[m].short) : '·'}
              </span>
            );
          })}
        </div>
        <p className="text-sm">
          {t('Present {p} · Absent {a} · Half day {h} · Leave {l} · Holiday {o}', { p: count('PRESENT'), a: count('ABSENT'), h: count('HALF'), l: count('LEAVE'), o: count('HOLIDAY') })}
        </p>

        <h2 className="slip-h">{t('Salary')}</h2>
        <SalaryCalc calc={slip.calc} />
        {slip.salaryTxn ? (
          slip.salaryTxn.amount !== slip.calc.gross && (
            <p className="text-sm">
              {t('Salary added')}: <strong>{formatINR(slip.salaryTxn.amount)}</strong>
              {slip.salaryTxn.note ? ` · ${slip.salaryTxn.note}` : ''}
            </p>
          )
        ) : (
          <p className="text-sm muted">{t('Salary for this month is not added to the account yet.')}</p>
        )}

        <h2 className="slip-h">{t('Account')}</h2>
        <table className="table slip-table">
          <tbody>
            <tr>
              <td>{t('Balance from earlier months')}</td>
              <td className="num">{formatINR(slip.opening)}</td>
            </tr>
            {slip.salaryTxn && (
              <tr>
                <td>
                  {t('Salary')} · {monthLabel(month)}
                </td>
                <td className="num">+{formatINR(slip.salaryTxn.amount)}</td>
              </tr>
            )}
            {others.map((x) => (
              <tr key={x._id}>
                <td>
                  {t(TXN[x.type][0])} · {formatDate(x.date)}
                  {x.note ? ` · ${x.note}` : ''}
                </td>
                <td className="num">
                  {TXN[x.type][1] > 0 ? '+' : '−'}
                  {formatINR(x.amount)}
                </td>
              </tr>
            ))}
            <tr className="slip-total">
              <td>{slip.closing >= 0 ? t('Still to pay') : t('Advance still to recover')}</td>
              <td className="num">{formatINR(Math.abs(slip.closing))}</td>
            </tr>
          </tbody>
        </table>

        <footer className="slip-sign">
          <span>{t('Worker’s signature')}</span>
          <span>{t('For {store}', { store: brandOf(store.storeName) })}</span>
        </footer>
      </article>
    </div>
  );
};

export default AdminSalarySlip;
