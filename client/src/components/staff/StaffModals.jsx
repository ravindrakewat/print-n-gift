import React, { useEffect, useState } from 'react';
import { Modal, Field } from '../ui';
import { createStaff, updateStaff, setStaffLogin, addStaffTxn, finalizeSalary } from '../../services/staffService';
import { errorMessage, formatINR } from '../../utils/format';
import { todayKey, dayKeyOf } from '../../utils/billing';
import { PERMISSIONS, ROLE_PRESETS, STAFF_ROLES } from '../../utils/permissions';
import { TXN, TXN_METHODS, monthLabel } from '../../utils/staff';
import { useT } from '../../i18n';

const Footer = ({ onClose, busy, label, form }) => {
  const { t } = useT();
  return (
    <>
      <button type="button" className="btn" onClick={onClose} disabled={busy}>
        {t('Cancel')}
      </button>
      <button type="submit" form={form} className="btn btn-primary" disabled={busy}>
        {busy && <span className="spinner" aria-hidden="true" />}
        {t(label)}
      </button>
    </>
  );
};

const emptyStaff = () => ({ name: '', phone: '', staffRole: 'FITTER', designation: '', payType: 'MONTHLY', salary: '', joinDate: todayKey(), address: '', emergencyContact: '', notes: '' });

/** Add or edit a worker. */
export const StaffFormModal = ({ open, staff, onClose, onSaved }) => {
  const { t } = useT();
  const [form, setForm] = useState(emptyStaff);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setError('');
    setForm(
      staff
        ? {
            name: staff.name || '',
            phone: staff.phone || '',
            staffRole: staff.staffRole || 'OTHER',
            designation: staff.designation || '',
            payType: staff.payType || 'MONTHLY',
            salary: staff.salary ?? '',
            joinDate: dayKeyOf(staff.joinDate),
            address: staff.address || '',
            emergencyContact: staff.emergencyContact || '',
            notes: staff.notes || '',
          }
        : emptyStaff()
    );
  }, [open, staff]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Name is required.');
    setBusy(true);
    setError('');
    try {
      const body = { ...form, salary: form.salary === '' ? 0 : Number(form.salary) };
      const res = staff ? await updateStaff(staff._id, body) : await createStaff(body);
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} title={staff ? 'Edit worker' : 'Add worker'} size="lg" footer={<Footer onClose={onClose} busy={busy} label="Save" form="staff-form" />}>
      <form id="staff-form" onSubmit={submit} noValidate>
        {error && <p className="alert alert-danger" role="alert">{t(error)}</p>}
        <div className="form-grid">
          <Field label="Name" required>
            <input className="input" value={form.name} onChange={set('name')} maxLength={100} autoComplete="off" />
          </Field>
          <Field label="Mobile number" hint="They sign in with this number if you give them a login">
            <input className="input" type="tel" inputMode="numeric" value={form.phone} onChange={set('phone')} maxLength={14} placeholder="98765 43210" />
          </Field>
          <Field label="Work">
            <select className="select" value={form.staffRole} onChange={set('staffRole')}>
              {STAFF_ROLES.map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Designation" hint="Optional, e.g. Senior fitter">
            <input className="input" value={form.designation} onChange={set('designation')} maxLength={60} />
          </Field>
          <Field label="Pay">
            <select className="select" value={form.payType} onChange={set('payType')}>
              <option value="MONTHLY">{t('Monthly salary')}</option>
              <option value="DAILY">{t('Daily wage')}</option>
            </select>
          </Field>
          <Field label={form.payType === 'DAILY' ? 'Wage per day (₹)' : 'Salary per month (₹)'}>
            <input className="input" type="number" inputMode="decimal" min="0" value={form.salary} onChange={set('salary')} />
          </Field>
          <Field label="Joining date">
            <input className="input" type="date" value={form.joinDate} onChange={set('joinDate')} />
          </Field>
          <Field label="Emergency contact" hint="Optional — name and number">
            <input className="input" value={form.emergencyContact} onChange={set('emergencyContact')} maxLength={100} />
          </Field>
          <Field label="Address" className="span-2">
            <input className="input" value={form.address} onChange={set('address')} maxLength={300} />
          </Field>
          <Field label="Notes" className="span-2">
            <textarea className="textarea" rows={2} value={form.notes} onChange={set('notes')} maxLength={1000} />
          </Field>
        </div>
        {!staff && <p className="text-sm muted">{t('What they can open after login is set from their work type. You can change it later.')}</p>}
      </form>
    </Modal>
  );
};

/** Permission checkboxes with "use the preset for this work type". */
export const PermissionPicker = ({ value, onChange, staffRole }) => {
  const { t } = useT();
  const toggle = (p) => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p]);
  return (
    <fieldset className="perm-picker">
      <legend className="field-label">{t('What they can open')}</legend>
      {PERMISSIONS.map(([p, label]) => (
        <label key={p} className="check">
          <input type="checkbox" checked={value.includes(p)} onChange={() => toggle(p)} />
          <span>{t(label)}</span>
        </label>
      ))}
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange([...(ROLE_PRESETS[staffRole] || [])])}>
        {t('Use the usual set for this work')}
      </button>
      <p className="text-xs muted">{t('Earnings, salary, staff, reports and settings are only for the owner.')}</p>
    </fieldset>
  );
};

/** Give / update a login: password and what they can open. */
export const LoginModal = ({ open, staff, onClose, onSaved }) => {
  const { t } = useT();
  const [password, setPassword] = useState('');
  const [perms, setPerms] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasLogin = Boolean(staff?.login?.isActive);
  useEffect(() => {
    if (!open || !staff) return;
    setPassword('');
    setError('');
    setPerms(staff.permissions || []);
  }, [open, staff]);

  const submit = async (e) => {
    e.preventDefault();
    if (!hasLogin && !staff.login && password.length < 8) return setError('Password must be at least 8 characters.');
    if (password && password.length < 8) return setError('Password must be at least 8 characters.');
    setBusy(true);
    setError('');
    try {
      const res = await setStaffLogin(staff._id, { password: password || undefined, permissions: perms });
      onSaved(res.data, password);
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'));
    } finally {
      setBusy(false);
    }
  };

  if (!staff) return null;
  return (
    <Modal open={open} onClose={busy ? undefined : onClose} title={hasLogin ? 'Login and access' : 'Give a login'} footer={<Footer onClose={onClose} busy={busy} label="Save" form="login-form" />}>
      <form id="login-form" onSubmit={submit} noValidate className="stack">
        {error && <p className="alert alert-danger" role="alert">{t(error)}</p>}
        <p className="text-sm">
          {t('Signs in at the website login with mobile {phone}.', { phone: staff.phone || '—' })}
        </p>
        <Field label={hasLogin || staff.login ? 'New password (leave empty to keep)' : 'Password'} hint="At least 8 characters. Tell it to the worker.">
          <input className="input" type="text" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} />
        </Field>
        <PermissionPicker value={perms} onChange={setPerms} staffRole={staff.staffRole} />
      </form>
    </Modal>
  );
};

/** Advance, salary payment, bonus or deduction. */
export const TxnModal = ({ open, staff, type: initialType = 'ADVANCE', month, onClose, onSaved }) => {
  const { t } = useT();
  const [form, setForm] = useState({ type: initialType, amount: '', date: todayKey(), method: 'CASH', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setForm({ type: initialType, amount: '', date: todayKey(), method: 'CASH', note: '' });
      setError('');
    }
  }, [open, initialType]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const money = ['ADVANCE', 'PAYMENT'].includes(form.type);

  const submit = async (e) => {
    e.preventDefault();
    if (!(Number(form.amount) > 0)) return setError('Enter an amount of at least ₹1.');
    setBusy(true);
    setError('');
    try {
      const res = await addStaffTxn(staff._id, { ...form, amount: Number(form.amount), month: form.type === 'PAYMENT' || form.type === 'BONUS' || form.type === 'DEDUCTION' ? month : undefined });
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'));
    } finally {
      setBusy(false);
    }
  };

  if (!staff) return null;
  return (
    <Modal open={open} onClose={busy ? undefined : onClose} title={t('Money entry · {name}', { name: staff.name })} footer={<Footer onClose={onClose} busy={busy} label="Save" form="txn-form" />}>
      <form id="txn-form" onSubmit={submit} noValidate>
        {error && <p className="alert alert-danger" role="alert">{t(error)}</p>}
        <div className="seg-choice" role="radiogroup" aria-label={t('Type')}>
          {['ADVANCE', 'PAYMENT', 'BONUS', 'DEDUCTION'].map((k) => (
            <button key={k} type="button" role="radio" aria-checked={form.type === k} className={`btn btn-sm ${form.type === k ? 'btn-primary' : ''}`} onClick={() => setForm((f) => ({ ...f, type: k }))}>
              {t(TXN[k][0])}
            </button>
          ))}
        </div>
        <p className="text-xs muted">
          {t(
            {
              ADVANCE: 'Money given before the salary. It is taken back from the salary balance.',
              PAYMENT: 'Salary paid to the worker.',
              BONUS: 'Extra earned (overtime, festival bonus). Adds to what you owe.',
              DEDUCTION: 'Fine or damage cut. Reduces what you owe.',
            }[form.type]
          )}
        </p>
        <div className="form-grid">
          <Field label="Amount (₹)" required>
            <input className="input" type="number" inputMode="decimal" min="1" value={form.amount} onChange={set('amount')} />
          </Field>
          <Field label="Date">
            <input className="input" type="date" max={todayKey()} value={form.date} onChange={set('date')} />
          </Field>
          {money && (
            <Field label="Paid by">
              <select className="select" value={form.method} onChange={set('method')}>
                {TXN_METHODS.map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Note" className={money ? '' : 'span-2'}>
            <input className="input" value={form.note} onChange={set('note')} maxLength={300} />
          </Field>
        </div>
        {form.type !== 'ADVANCE' && month && <p className="text-xs muted">{t('Counted in {month}.', { month: monthLabel(month) })}</p>}
      </form>
    </Modal>
  );
};

/** Add a month's salary to the worker's account (amount from attendance, can be changed). */
export const FinalizeModal = ({ open, row, month, onClose, onSaved }) => {
  const { t } = useT();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open && row) {
      setAmount(String(row.calc.gross));
      setNote('');
      setError('');
    }
  }, [open, row]);
  if (!row) return null;
  const c = row.calc;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await finalizeSalary(row.staff._id, { month, amount: Number(amount), note });
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={busy ? undefined : onClose} title={t('Salary for {month} · {name}', { month: monthLabel(month), name: row.staff.name })} footer={<Footer onClose={onClose} busy={busy} label="Add salary" form="fin-form" />}>
      <form id="fin-form" onSubmit={submit} noValidate className="stack">
        {error && <p className="alert alert-danger" role="alert">{t(error)}</p>}
        <SalaryCalc calc={c} />
        <Field label="Salary to add (₹)" hint="Worked out from attendance. Change it if needed.">
          <input className="input" type="number" inputMode="decimal" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Note">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </Field>
      </form>
    </Modal>
  );
};

/** How the salary was worked out, in plain words. */
export const SalaryCalc = ({ calc: c }) => {
  const { t } = useT();
  if (!c) return null;
  return (
    <dl className="salary-calc text-sm">
      <div>
        <dt>{t(c.payType === 'DAILY' ? 'Wage per day' : 'Monthly salary')}</dt>
        <dd>{formatINR(c.rate)}</dd>
      </div>
      <div>
        <dt>{t('Attendance')}</dt>
        <dd>
          {t('P {p} · A {a} · H {h} · L {l} · Off {o}', { p: c.present, a: c.absent, h: c.half, l: c.leave, o: c.holiday })}
          {c.unmarked > 0 && <span className="muted"> · {t('{count} not marked', { count: c.unmarked })}</span>}
        </dd>
      </div>
      {c.payType === 'DAILY' ? (
        <div>
          <dt>{t('Paid days')}</dt>
          <dd>{t('{days} days × {rate}', { days: c.paidDays, rate: formatINR(c.rate) })}</dd>
        </div>
      ) : (
        <div>
          <dt>{t('Cut')}</dt>
          <dd>
            {c.unpaidDays > 0 ? t('{days} days × {rate} per day', { days: c.unpaidDays, rate: formatINR(c.perDay) }) : t('No cut')}
            {c.notEmployed > 0 && <span className="muted"> · {t('includes {count} days before joining / after leaving', { count: c.notEmployed })}</span>}
          </dd>
        </div>
      )}
      <div className="salary-calc-total">
        <dt>{t('Salary for the month')}</dt>
        <dd>{formatINR(c.gross)}</dd>
      </div>
      {c.payType !== 'DAILY' && c.unmarked > 0 && <p className="text-xs muted">{t('Days not marked are paid. Absent and leave days are cut; mark paid days off as Holiday.')}</p>}
      {c.payType === 'DAILY' && c.unmarked > 0 && <p className="text-xs muted">{t('Daily wage is paid only for days marked present, half day or holiday.')}</p>}
    </dl>
  );
};
