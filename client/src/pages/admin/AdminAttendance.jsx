import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CheckCheck, Save } from 'lucide-react';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { ErrorState, Spinner } from '../../components/ui';
import { MonthNav } from './AdminStaffDetail';
import { dayAttendance, markAttendance, monthAttendance } from '../../services/staffService';
import { errorMessage, formatDate } from '../../utils/format';
import { todayKey } from '../../utils/billing';
import { ROLE_LABEL, isOwner } from '../../utils/permissions';
import { ATT, ATTENDANCE, thisMonth, shiftDay, weekday, isSunday } from '../../utils/staff';
import { useAuth } from '../../context/AuthContext';
import { useT } from '../../i18n';

/** Mark today's (or any past day's) attendance for everyone in one go. */
const DayView = ({ toast }) => {
  const { t } = useT();
  const { user } = useAuth();
  const [date, setDate] = useState(todayKey());
  const [rows, setRows] = useState(null);
  const [saved, setSaved] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setRows(null);
    setError('');
    dayAttendance(date)
      .then((res) => {
        setRows(res.data.rows);
        setSaved(Object.fromEntries(res.data.rows.map((r) => [r.staff._id, `${r.status}|${r.note}`])));
      })
      .catch((err) => setError(errorMessage(err, 'Could not load attendance.')));
  }, [date]);
  useEffect(load, [load]);

  const changed = useMemo(() => (rows || []).filter((r) => saved[r.staff._id] !== `${r.status}|${r.note}`), [rows, saved]);
  const set = (id, patch) => setRows((rs) => rs.map((r) => (r.staff._id === id ? { ...r, ...patch } : r)));
  const allPresent = () => setRows((rs) => rs.map((r) => (r.status ? r : { ...r, status: 'PRESENT' })));

  const save = async () => {
    setBusy(true);
    try {
      const res = await markAttendance({ date, entries: changed.map((r) => ({ staff: r.staff._id, status: r.status, note: r.note })) });
      setRows(res.data.rows);
      setSaved(Object.fromEntries(res.data.rows.map((r) => [r.staff._id, `${r.status}|${r.note}`])));
      toast('Attendance saved');
    } catch (err) {
      toast(errorMessage(err, 'Could not save attendance.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const counts = ATTENDANCE.map(([k, , label]) => [label, (rows || []).filter((r) => r.status === k).length]).filter(([, n]) => n);
  const unmarked = (rows || []).filter((r) => !r.status).length;

  return (
    <Panel
      title={`${formatDate(date)} · ${t(weekday(date))}`}
      actions={
        <div className="month-nav">
          <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => setDate(shiftDay(date, -1))} aria-label={t('Previous day')}>
            <ChevronLeft size={16} />
          </button>
          <input className="input input-sm" type="date" max={todayKey()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t('Date')} />
          <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => setDate(shiftDay(date, 1))} disabled={date >= todayKey()} aria-label={t('Next day')}>
            <ChevronRight size={16} />
          </button>
        </div>
      }
    >
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <p className="muted">
          {t('No staff working on this day.')} {isOwner(user) && <Link to="/admin/staff">{t('Add workers')}</Link>}
        </p>
      ) : (
        <>
          <div className="row-between att-day-bar">
            <p className="text-sm muted">
              {counts.map(([label, n]) => `${t(label)} ${n}`).join(' · ')}
              {unmarked > 0 && `${counts.length ? ' · ' : ''}${t('{count} not marked', { count: unmarked })}`}
            </p>
            {unmarked > 0 && (
              <button type="button" className="btn btn-sm" onClick={allPresent}>
                <CheckCheck size={15} /> {t('Rest are present')}
              </button>
            )}
          </div>
          <ul className="att-day">
            {rows.map((r) => (
              <li key={r.staff._id}>
                <div className="att-day-who">
                  {isOwner(user) ? <Link to={`/admin/staff/${r.staff._id}`}>{r.staff.name}</Link> : <strong>{r.staff.name}</strong>}
                  <span className="text-xs muted">{t(ROLE_LABEL[r.staff.staffRole] || '')}</span>
                </div>
                <div className="att-marks" role="radiogroup" aria-label={t('Attendance for {name}', { name: r.staff.name })}>
                  {ATTENDANCE.map(([k, short, label, tone]) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={r.status === k}
                      title={t(label)}
                      className={`att-mark ${r.status === k ? `is-on is-${tone}` : ''}`}
                      onClick={() => set(r.staff._id, { status: r.status === k ? '' : k })}
                    >
                      {t(short)}
                    </button>
                  ))}
                </div>
                <input className="input input-sm att-note" placeholder={t('Note')} value={r.note} onChange={(e) => set(r.staff._id, { note: e.target.value })} maxLength={200} aria-label={t('Note for {name}', { name: r.staff.name })} />
              </li>
            ))}
          </ul>
          <div className="att-save">
            <span className="text-xs muted">
              {ATTENDANCE.map(([k, short, label]) => `${t(short)} = ${t(label)}`).join(' · ')}
            </span>
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !changed.length}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <Save size={16} />} {changed.length ? t('Save ({count})', { count: changed.length }) : t('Saved')}
            </button>
          </div>
        </>
      )}
    </Panel>
  );
};

/** The month as a register: one row per worker, one column per day, totals at the end. */
const MonthView = () => {
  const { t } = useT();
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setData(null);
    setError('');
    monthAttendance({ month })
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err, 'Could not load attendance.')));
  }, [month]);
  useEffect(load, [load]);
  return (
    <Panel title="Month register" actions={<MonthNav month={month} onChange={setMonth} />}>
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? (
        <Spinner />
      ) : (
        <div className="table-wrap att-month-wrap">
          <table className="table att-month">
            <thead>
              <tr>
                <th className="att-month-name">{t('Name')}</th>
                {data.days.map((d) => (
                  <th key={d} className={isSunday(d) ? 'is-sunday' : ''} title={formatDate(d)}>
                    {Number(d.slice(8))}
                  </th>
                ))}
                <th title={t('Present')}>P</th>
                <th title={t('Absent')}>A</th>
                <th title={t('Half day')}>H</th>
                <th title={t('Leave')}>L</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.staff._id}>
                  <td className="att-month-name">{r.staff.name}</td>
                  {data.days.map((d) => {
                    const m = r.days[d];
                    return (
                      <td key={d} className={`${m ? `is-${ATT[m].tone}` : ''} ${isSunday(d) ? 'is-sunday' : ''}`} title={`${formatDate(d)}${m ? ` · ${t(ATT[m].label)}` : ''}${r.notes[d] ? ` · ${r.notes[d]}` : ''}`}>
                        {m ? t(ATT[m].short) : d > data.today ? '' : '·'}
                      </td>
                    );
                  })}
                  <td>
                    <strong>{r.summary.present}</strong>
                  </td>
                  <td>{r.summary.absent}</td>
                  <td>{r.summary.half}</td>
                  <td>{r.summary.leave}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
};

const AdminAttendance = () => {
  const { t } = useT();
  const [toast, toastNode] = useToast();
  const [tab, setTab] = useState('day');
  return (
    <>
      <PageHeader title="Attendance" description="Mark who came today. Salary is worked out from this at the end of the month." />
      <div className="chip-row enquiry-tabs" role="tablist" style={{ marginBottom: 'var(--space-4)' }}>
        {[
          ['day', 'Daily'],
          ['month', 'Month register'],
        ].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'is-active' : ''}`} onClick={() => setTab(k)}>
            {t(label)}
          </button>
        ))}
      </div>
      {tab === 'day' ? <DayView toast={toast} /> : <MonthView />}
      {toastNode}
    </>
  );
};

export default AdminAttendance;
