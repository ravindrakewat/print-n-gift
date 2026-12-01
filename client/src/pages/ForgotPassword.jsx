import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck, AlertCircle } from 'lucide-react';
import { authService } from '../services/authService';
import { usePageTitle } from '../hooks/useCategories';
import { useStoreSettings } from '../hooks/useStoreSettings';
import AuthLayout from '../components/account/AuthLayout';
import { Field } from '../components/ui';
import { errorMessage } from '../utils/format';
import { t } from '../i18n';

const ForgotPassword = () => {
  usePageTitle('Reset your password');
  const settings = useStoreSettings();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await authService.forgotPassword(email.trim());
      // Only returned by non-production servers, so the flow can be tested without email.
      if (res?.data?.resetToken) setDevLink(`/reset-password?token=${res.data.resetToken}`);
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <p>
      Remembered it?{' '}
      <Link to="/login" className="link">
        {t("Back to sign in")}
      </Link>
    </p>
  );

  if (!settings.passwordResetByEmail && !devLink && !sent) {
    return (
      <AuthLayout title={t("Forgot your password?")} footer={footer}>
        <p className="muted">
          {t("Please contact us and we’ll help you get back into your account")}
          {settings.supportEmail ? (
            <>
              {' '}
              at{' '}
              <a className="link" href={`mailto:${settings.supportEmail}?subject=Password%20reset`}>
                {settings.supportEmail}
              </a>
            </>
          ) : null}
          {settings.supportPhone ? <> or call {settings.supportPhone}</> : null}.
        </p>
        {import.meta.env.DEV && (
        <details className="text-sm muted">
          <summary style={{ cursor: 'pointer' }}>{t("I’m testing the app locally")}</summary>
          <form onSubmit={submit} noValidate className="stack" style={{ marginTop: 'var(--space-3)' }}>
            <Field label={t("Email")} error={error}>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <button type="submit" className="btn" disabled={busy}>
              {t("Get a test reset link")}
            </button>
          </form>
        </details>
        )}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("Forgot your password?")} subtitle={sent ? undefined : 'Enter your email and we’ll send you a link to choose a new one.'} footer={footer}>
      {sent ? (
        <div className="stack">
          <p className="alert alert-success" role="status">
            <MailCheck size={18} />
            <span>If an account exists for {email}, we’ve emailed a reset link. It expires shortly, so use it soon.</span>
          </p>
          {devLink && (
            <p className="alert alert-info">
              <span>
                Development server: <Link to={devLink} className="link">open the reset link</Link>.
              </span>
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="stack" style={{ '--stack': 'var(--space-4)' }}>
          <Field label={t("Email")} error={error}>
            <input className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </Field>
          {error && !email && (
            <p className="alert alert-danger" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </p>
          )}
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy && <span className="spinner" aria-hidden="true" />} Send reset link
          </button>
        </form>
      )}
    </AuthLayout>
  );
};

export default ForgotPassword;
