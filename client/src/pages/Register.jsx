import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/useCategories';
import AuthLayout from '../components/account/AuthLayout';
import PasswordInput from '../components/account/PasswordInput';
import { Field } from '../components/ui';
import { errorMessage } from '../utils/format';
import { t } from '../i18n';

const RULES = [
  [/.{8,}/, 'At least 8 characters'],
  [/[A-Z]/, 'An upper-case letter'],
  [/[a-z]/, 'A lower-case letter'],
  [/\d/, 'A number'],
];

const Register = () => {
  usePageTitle('Create account');
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/';

  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: '' }));
    if (error) setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!form.firstName.trim()) found.firstName = 'Enter your first name';
    if (!form.lastName.trim()) found.lastName = 'Enter your last name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) found.email = 'Enter a valid email address';
    if (!/^[6-9]\d{9}$/.test(form.phone.trim())) found.phone = 'Enter a 10-digit mobile number';
    if (!RULES.every(([re]) => re.test(form.password))) found.password = 'Your password doesn’t meet all the rules below';
    if (form.confirm !== form.password) found.confirm = 'Passwords don’t match';
    setErrors(found);
    if (Object.keys(found).length) {
      e.currentTarget.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    setBusy(true);
    try {
      await register({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'We could not create your account.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={t("Create your account")}
      subtitle="Save addresses, track orders and reorder your favourites."
      footer={
        <p>
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="link">
            {t("Sign in")}
          </Link>
        </p>
      }
    >
      <form onSubmit={submit} noValidate className="stack" style={{ '--stack': 'var(--space-4)' }}>
        <div className="form-grid">
          <Field label={t("First name")} required error={errors.firstName}>
            <input className="input" autoComplete="given-name" value={form.firstName} onChange={set('firstName')} autoFocus />
          </Field>
          <Field label={t("Last name")} required error={errors.lastName}>
            <input className="input" autoComplete="family-name" value={form.lastName} onChange={set('lastName')} />
          </Field>
        </div>
        <Field label={t("Email")} required error={errors.email}>
          <input className="input" type="email" inputMode="email" autoComplete="email" value={form.email} onChange={set('email')} />
        </Field>
        <Field label={t("Mobile number")} required error={errors.phone} hint={t("For delivery updates")}>
          <input className="input" type="tel" inputMode="numeric" maxLength={10} autoComplete="tel-national" value={form.phone} onChange={set('phone')} />
        </Field>
        <Field label={t("Password")} required error={errors.password}>
          <PasswordInput autoComplete="new-password" value={form.password} onChange={set('password')} />
        </Field>
        <ul className="password-rules" aria-label={t("Password requirements")}>
          {RULES.map(([re, label]) => {
            const ok = re.test(form.password);
            return (
              <li key={label} className={ok ? 'is-ok' : ''}>
                <Check size={13} aria-hidden="true" /> {t(label)}
                <span className="sr-only">{ok ? ' (met)' : ' (not met)'}</span>
              </li>
            );
          })}
        </ul>
        <Field label={t("Confirm password")} required error={errors.confirm}>
          <PasswordInput autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
        </Field>
        {error && (
          <p className="alert alert-danger" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} Create account
        </button>
      </form>
    </AuthLayout>
  );
};

export default Register;
