import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { authService } from '../services/authService';
import { usePageTitle } from '../hooks/useCategories';
import AuthLayout from '../components/account/AuthLayout';
import PasswordInput from '../components/account/PasswordInput';
import { Field } from '../components/ui';
import { errorMessage } from '../utils/format';
import { t } from '../i18n';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

const ResetPassword = () => {
  usePageTitle('Choose a new password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!PASSWORD_RULE.test(form.password)) found.password = 'At least 8 characters with upper- and lower-case letters and a number';
    if (form.confirm !== form.password) found.confirm = 'Passwords don’t match';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setError('');
    try {
      await authService.resetPassword({ token, password: form.password });
      navigate('/login', { replace: true, state: { notice: 'Your password has been reset. Please sign in.' } });
    } catch (err) {
      setError(errorMessage(err, 'This reset link is invalid or has expired.'));
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <p>
      <Link to="/forgot-password" className="link">
        {t("Request a new link")}
      </Link>
    </p>
  );

  if (!/^[a-f0-9]{64}$/.test(token)) {
    return (
      <AuthLayout title={t("Link not valid")} footer={footer}>
        <p className="muted">{t("This password reset link is incomplete or invalid. Please request a new one.")}</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("Choose a new password")} footer={footer}>
      <form onSubmit={submit} noValidate className="stack" style={{ '--stack': 'var(--space-4)' }}>
        <Field label={t("New password")} error={errors.password} hint={t("At least 8 characters, with upper- and lower-case letters and a number")}>
          <PasswordInput autoComplete="new-password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} autoFocus />
        </Field>
        <Field label={t("Confirm new password")} error={errors.confirm}>
          <PasswordInput autoComplete="new-password" value={form.confirm} onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))} />
        </Field>
        {error && (
          <p className="alert alert-danger" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} Save new password
        </button>
      </form>
    </AuthLayout>
  );
};

export default ResetPassword;
