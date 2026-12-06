import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Pencil, KeyRound, ChevronLeft, ChevronRight, Printer, Plus, UserX, UserCheck, Trash2, Phone } from 'lucide-react';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { ConfirmDialog, ErrorState, Spinner } from '../../components/ui';
import { StaffFormModal, LoginModal, TxnModal, SalaryCalc } from '../../components/staff/StaffModals';
import { BalanceText } from './AdminStaff';
import { getStaff, updateStaff, removeStaffLogin, monthAttendance, markAttendance, voidStaffTxn, staffJobs } from '../../services/staffService';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { PERMISSIONS, ROLE_LABEL } from '../../utils/permissions';
import { ATT, ATTENDANCE, TXN, thisMonth, shiftMonth, monthLabel, weekday, isSunday } from '../../utils/staff';
import { useT } from '../../i18n';

const NEXT_MARK = { '': 'PRESENT', PRESENT: 'ABSENT', ABSENT: 'HALF', HALF: 'LEAVE', LEAVE: 'HOLIDAY', HOLIDAY: '' };

export const MonthNav = ({ month, onChange, max = thisMonth() }) => {
  const { t } = useT();
  return (
    <div className="month-nav">
      <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => onChange(shiftMonth(month, -1))} aria-label={t('Previous month')}>
        <ChevronLeft size={16} />
      </button>
      <strong>{monthLabel(month)}</strong>
      <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => onChange(shiftMonth(month, 1))} disabled={month >= max} aria-label={t('Next month')}>
        <ChevronRight size={16} />
      </button>
    </div>
  );
};

/** One month as a calendar; tap a day to change the mark (P → A → H → L → Off → none). */
const AttendanceCalendar = ({ staffId, month, toast, onChanged }) => {
  const { t } = useT();
  const [data, setData] = useState(null);
  const [saving, setSaving] = useState('');
  const load = useCallback(() => {
    monthAttendance({ month, staff: staffId })
      .then((res) => setData(res.data))
      .catch((err) => toast(errorMessage(err, 'Could not load attendance.'), 'error'));
  }, [month, staffId, toast]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  if (!data) return <Spinner />;
  const row = data.rows[0];
  if (!row) return <p className="muted">{t('Not working here in this month.')}</p>;
  const first = new Date(`${data.days[0]}T12:00:00+05:30`).getDay(); // 0 = Sunday
  const pad = (first + 6) % 7; // weeks start on Monday
  const tap = async (day) => {
    const next = NEXT_MARK[row.days[day] || ''];
    setSaving(day);
    try {
      await markAttendance({ date: day, entries: [{ staff: staffId, status: next }] });
      setData((d) => ({ ...d, rows: [{ ...row, days: { ...row.days, [day]: next || undefined } }] }));
      onChanged?.();
      load();
    } catch (err) {
      toast(errorMessage(err, 'Could not save attendance.'), 'error');
    } finally {
      setSaving('');
    }
  };
  const employed = (day) => (!row.staff.joinDate || day >= row.staff.joinDate.slice(0, 10)) && (!row.staff.leftDate || day <= row.staff.leftDate.slice(0, 10));
  return (
    <div>
      <div className="att-cal" role="grid" aria-label={t('Attendance')}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <span key={d} className="att-cal-head">
            {t(d)}
          </span>
        ))}
        {Array.from({ length: pad }, (_, i) => (
          <span key={`p${i}`} />
        ))}
        {data.days.map((day) => {
          const mark = row.days[day];
          const future = day > data.today;
          const off = !employed(day);
          return (
            <button
              key={day}
              type="button"
              className={`att-cal-day ${mark ? `is-${ATT[mark].tone}` : ''} ${isSunday(day) ? 'is-sunday' : ''} ${day === data.today ? 'is-today' : ''}`}
              disabled={future || off || saving === day}
              onClick={() => tap(day)}
              title={`${formatDate(day)}${mark ? ` · ${t(ATT[mark].label)}` : ''}${row.notes[day] ? ` · ${row.notes[day]}` : ''}`}
            >
              <span className="att-cal-num">{Number(day.slice(8))}</span>
              <span className="att-cal-mark">{mark ? t(ATT[mark].short) : ''}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs muted att-legend">
        {ATTENDANCE.map(([k, short, label]) => (
          <span key={k}>
            <strong>{t(short)}</strong> = {t(label)}
          </span>
        ))}
        <span>{t('Tap a day to change it.')}</span>
      </p>
      <SalaryCalc calc={row.summary} />
    </div>
  );
};

const JobsDone = ({ staffId, month }) => {
  const { t } = useT();
  const [data, setData] = useState(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    setData(null);
    staffJobs(staffId, all ? {} : { month })
      .then((res) => setData(res.data))
      .catch(() => setData({ rows: [], totals: { jobs: 0, done: 0, sqft: 0 } }));
  }, [staffId, month, all]);
  if (!data) return <Spinner />;
  return (
    <div>
      <div className="row-between" style={{ marginBottom: 'var(--space-3)', flexWrap: 'wrap', gap: 8 }}>
        <p className="text-sm">
          {t('{jobs} jobs · {done} finished · {sqft} sq.ft finished', { jobs: data.totals.jobs, done: data.totals.done, sqft: data.totals.sqft })}
        </p>
        <label className="check">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          <span>{t('All months')}</span>
        </label>
      </div>
      {data.rows.length === 0 ? (
        <p className="muted text-sm">{t('No jobs given to this worker yet. Give work from the job’s page (Jobs → open a job → Workers).')}</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('Job')}</th>
                <th>{t('Work')}</th>
                <th className="num">{t('Sq.ft')}</th>
                <th>{t('Status')}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((j) => (
                <tr key={j._id}>
                  <td>
                    <Link to={`/admin/enquiries/${j.enquiryNumber}`}>{j.enquiryNumber}</Link>
                    <div className="text-xs muted">{j.name}</div>
                  </td>
                  <td className="text-sm">
                    {j.signage?.width ? `${j.signage.material || t('Board')} ${j.signage.width}×${j.signage.height}${j.signage.quantity > 1 ? ` ×${j.signage.quantity}` : ''}` : (j.items || []).map((i) => i.name).join(', ') || '—'}
                    {j.work?.teamName && <div className="text-xs muted">{j.work.teamName}</div>}
                  </td>
                  <td className="num">{j.signage?.sqft || '—'}</td>
                  <td className="text-sm">
                    {j.work?.installStatus === 'DONE' ? (
                      <span className="badge badge-success">{t('Installed')} {j.work.installedAt ? formatDate(j.work.installedAt) : ''}</span>
                    ) : j.status === 'COMPLETED' || j.work?.stage === 'READY' ? (
                      <span className="badge badge-success">{t('Ready')}</span>
                    ) : (
                      <span className="badge badge-warning">{t('In progress')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/** One worker: details, login and access, attendance calendar, salary account and work done. */
const AdminStaffDetail = () => {
  const { id } = useParams();
  const { t } = useT();
  const [toast, toastNode] = useToast();
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [month, setMonth] = useState(thisMonth());
  const [modal, setModal] = useState(''); // edit | login | txn
  const [txnType, setTxnType] = useState('ADVANCE');
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [showVoid, setShowVoid] = useState(false);

  const load = useCallback(() => {
    getStaff(id)
      .then((res) => setS(res.data))
      .catch((err) => setError(errorMessage(err, 'Could not load this worker.')));
  }, [id]);
  useEffect(load, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!s) return <Spinner />;

  const openTxn = (type) => {
    setTxnType(type);
    setModal('txn');
  };
  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res?.data?._id === s._id) setS(res.data);
      else load();
      toast(okMsg);
      setConfirm(null);
    } catch (err) {
      toast(errorMessage(err, 'Could not save.'), 'error');
    } finally {
      setBusy(false);
    }
  };
  const txns = (s.txns || []).filter((x) => showVoid || x.status !== 'VOID');
  const voidCount = (s.txns || []).filter((x) => x.status === 'VOID').length;

  return (
    <>
      <PageHeader
        title={s.name}
        description={`${t(ROLE_LABEL[s.staffRole] || s.staffRole)}${s.designation ? ` · ${s.designation}` : ''}`}
        back={{ to: '/admin/staff', label: 'Staff' }}
        actions={
          <>
            {s.phone && (
              <a className="btn btn-sm" href={`tel:${s.phone}`}>
                <Phone size={15} /> {s.phone}
              </a>
            )}
            <button type="button" className="btn btn-sm" onClick={() => setModal('edit')}>
              <Pencil size={15} /> {t('Edit')}
            </button>
            {s.isActive ? (
              <button type="button" className="btn btn-sm" onClick={() => setConfirm('left')}>
                <UserX size={15} /> {t('Left the job')}
              </button>
            ) : (
              <button type="button" className="btn btn-sm" onClick={() => run(() => updateStaff(s._id, { isActive: true }), 'Marked as working again')}>
                <UserCheck size={15} /> {t('Working again')}
              </button>
            )}
          </>
        }
      />

      {!s.isActive && (
        <p className="alert alert-warning">
          {t('Left on {date}. Their login is off; records are kept.', { date: s.leftDate ? formatDate(s.leftDate) : '—' })}
        </p>
      )}

      <div className="staff-grid">
        <Panel title="Details">
          <dl className="staff-dl text-sm">
            <div>
              <dt>{t('Pay')}</dt>
              <dd>{s.salary ? `${formatINR(s.salary)} ${t(s.payType === 'DAILY' ? '/ day' : '/ month')}` : '—'}</dd>
            </div>
            <div>
              <dt>{t('Joining date')}</dt>
              <dd>{s.joinDate ? formatDate(s.joinDate) : '—'}</dd>
            </div>
            {s.address && (
              <div>
                <dt>{t('Address')}</dt>
                <dd>{s.address}</dd>
              </div>
            )}
            {s.emergencyContact && (
              <div>
                <dt>{t('Emergency contact')}</dt>
                <dd>{s.emergencyContact}</dd>
              </div>
            )}
            {s.notes && (
              <div>
                <dt>{t('Notes')}</dt>
                <dd style={{ whiteSpace: 'pre-wrap' }}>{s.notes}</dd>
              </div>
            )}
          </dl>
        </Panel>

        <Panel
          title="Login and access"
          actions={
            s.isActive && (
              <button type="button" className="btn btn-sm" onClick={() => setModal('login')}>
                <KeyRound size={15} /> {s.login?.isActive ? t('Change') : t('Give a login')}
              </button>
            )
          }
        >
          {s.login?.isActive ? (
            <>
              <p className="text-sm">
                <span className="badge badge-success">{t('Can log in')}</span> {t('with mobile {phone} on the website login page.', { phone: s.login.phone })}
              </p>
              <ul className="perm-list text-sm">
                {PERMISSIONS.filter(([p]) => (s.permissions || []).includes(p)).map(([p, label]) => (
                  <li key={p}>{t(label)}</li>
                ))}
                {!(s.permissions || []).length && <li className="muted">{t('Only their own page (attendance and salary account).')}</li>}
              </ul>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirm('logout')}>
                {t('Turn off login')}
              </button>
            </>
          ) : (
            <p className="text-sm muted">{t('No login. Give one so they can see their jobs, mark progress, or make bills — only what you allow.')}</p>
          )}
        </Panel>
      </div>

      <div className="row-between staff-month-bar">
        <h2 className="h3">{t('Month')}</h2>
        <MonthNav month={month} onChange={setMonth} />
      </div>

      <div className="staff-grid">
        <Panel title="Attendance">
          <AttendanceCalendar staffId={s._id} month={month} toast={toast} />
        </Panel>

        <Panel
          title="Salary account"
          actions={
            <Link to={`/admin/staff/${s._id}/slip/${month}`} className="btn btn-sm">
              <Printer size={15} /> {t('Salary slip')}
            </Link>
          }
        >
          <p className="staff-balance">
            <BalanceText value={s.balance} />
          </p>
          <div className="btn-row">
            {['ADVANCE', 'PAYMENT', 'BONUS', 'DEDUCTION'].map((k) => (
              <button key={k} type="button" className={`btn btn-sm ${k === 'PAYMENT' ? 'btn-primary' : ''}`} onClick={() => openTxn(k)}>
                <Plus size={14} /> {t(TXN[k][0])}
              </button>
            ))}
          </div>
          <p className="text-xs muted">{t('Add the month’s salary from the Salary page (worked out from attendance).')}</p>
          {txns.length === 0 ? (
            <p className="muted text-sm">{t('No entries yet.')}</p>
          ) : (
            <ul className="ledger">
              {txns.map((x) => (
                <li key={x._id} className={x.status === 'VOID' ? 'is-void' : ''}>
                  <div>
                    <strong>{t(TXN[x.type][0])}</strong>
                    {x.type === 'SALARY' && x.month && <span className="muted"> · {monthLabel(x.month)}</span>}
                    <div className="text-xs muted">
                      {formatDate(x.date)}
                      {x.method ? ` · ${t(x.method === 'BANK' ? 'Bank transfer' : x.method === 'CASH' ? 'Cash' : x.method === 'OTHER' ? 'Other' : x.method)}` : ''}
                      {x.note ? ` · ${x.note}` : ''}
                      {x.createdBy ? ` · ${x.createdBy}` : ''}
                    </div>
                    {x.status === 'VOID' && <div className="text-xs text-danger">{t('Removed')}: {x.voidReason}</div>}
                  </div>
                  <span className={`ledger-amt ${TXN[x.type][1] > 0 ? 'is-plus' : 'is-minus'}`}>
                    {TXN[x.type][1] > 0 ? '+' : '−'}
                    {formatINR(x.amount)}
                  </span>
                  {x.status !== 'VOID' && (
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={t('Remove entry')} title={t('Remove entry')} onClick={() => setConfirm({ txn: x })}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {voidCount > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowVoid((v) => !v)}>
              {showVoid ? t('Hide removed entries') : t('Show removed entries ({count})', { count: voidCount })}
            </button>
          )}
        </Panel>
      </div>

      <Panel title="Work done">
        <JobsDone staffId={s._id} month={month} />
      </Panel>

      <StaffFormModal
        open={modal === 'edit'}
        staff={s}
        onClose={() => setModal('')}
        onSaved={(x) => {
          setModal('');
          setS(x);
          toast('Saved');
        }}
      />
      <LoginModal
        open={modal === 'login'}
        staff={s}
        onClose={() => setModal('')}
        onSaved={(x) => {
          setModal('');
          setS(x);
          toast('Login saved');
        }}
      />
      <TxnModal
        open={modal === 'txn'}
        staff={s}
        type={txnType}
        month={month}
        onClose={() => setModal('')}
        onSaved={() => {
          setModal('');
          toast('Entry added');
          load();
        }}
      />
      <ConfirmDialog
        open={confirm === 'left'}
        title="Mark as left?"
        message="Their login is turned off. Attendance, salary account and work history are kept."
        confirmLabel="Mark as left"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run(() => updateStaff(s._id, { isActive: false }), 'Marked as left')}
      />
      <ConfirmDialog
        open={confirm === 'logout'}
        title="Turn off login?"
        message="They are signed out on every phone and cannot log in until you give the login again."
        confirmLabel="Turn off"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run(() => removeStaffLogin(s._id), 'Login turned off')}
      />
      <ConfirmDialog
        open={Boolean(confirm?.txn)}
        title="Remove this entry?"
        message="It stays in the history as removed and no longer counts in the balance."
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        onCancel={() => {
          setConfirm(null);
          setVoidReason('');
        }}
        onConfirm={() =>
          run(async () => {
            await voidStaffTxn(confirm.txn._id, voidReason);
            setVoidReason('');
          }, 'Entry removed')
        }
      >
        <input className="input" placeholder={t('Reason (optional)')} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} maxLength={300} aria-label={t('Reason')} />
      </ConfirmDialog>
      {toastNode}
    </>
  );
};

export default AdminStaffDetail;
