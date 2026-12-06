import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/useCategories';
import AuthLayout from '../components/account/AuthLayout';
import PasswordInput from '../components/account/PasswordInput';
import { Field } from '../components/ui';
import { errorMessage } from '../utils/format';
import { t } from '../i18n';
import { homePath } from '../utils/permissions';

const Login = () => {
  usePageTitle('Sign in');
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname ? `${location.state.from.pathname}${location.state.from.search || ''}` : '/';
  const notice = location.state?.notice;

  const [form, setForm] = useState({ email: '', password: '' });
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
    const id = form.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id) && !/^[6-9]\d{9}$/.test(id)) found.email = 'Enter a valid email address or 10-digit mobile number';
    if (!form.password) found.password = 'Enter your password';
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const res = await login({ email: form.email.trim(), password: form.password });
      const u = res?.data?.user;
      // Staff logins go straight to their admin page; the owner to the dashboard.
      if (u?.role === 'staff') navigate(from.startsWith('/admin') ? from : homePath(u), { replace: true });
      else navigate(u?.role === 'admin' && from === '/' ? '/admin/dashboard' : from, { replace: true });
    } catch (err) {
      setError(err.response?.status === 429 ? errorMessage(err) : errorMessage(err, 'Incorrect email or password.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={t("Welcome back")}
      subtitle="Sign in to track orders, save favourites and check out faster."
      footer={
        <p>
          {t('New to Print-N-Gift?')}{' '}
          <Link to="/register" state={location.state} className="link">
            {t("Create an account")}
          </Link>
        </p>
      }
    >
      {notice && (
        <p className="alert alert-success" role="status">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
        </p>
      )}
      <form onSubmit={submit} noValidate className="stack" style={{ '--stack': 'var(--space-4)' }}>
        <Field label={t('Email or mobile (staff)')} error={errors.email}>
          <input className="input" type="text" autoComplete="username" inputMode="email" value={form.email} onChange={set('email')} autoFocus />
        </Field>
        <div className="field">
          <div className="row-between">
            <label className="field-label" htmlFor="login-password">
              {t("Password")}
            </label>
            <Link to="/forgot-password" className="link text-sm">
              {t("Forgot password?")}
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            value={form.password}
            onChange={set('password')}
            aria-invalid={errors.password ? 'true' : undefined}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
          />
          {errors.password && (
            <span id="login-password-error" className="field-error">
              {errors.password}
            </span>
          )}
        </div>
        {error && (
          <p className="alert alert-danger" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} Sign in
        </button>
      </form>
    </AuthLayout>
  );
};

export default Login;
