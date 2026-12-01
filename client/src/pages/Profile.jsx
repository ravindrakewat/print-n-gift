import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapPin, Plus, Pencil, Trash2, MessagesSquare, Heart, Bell, KeyRound, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import userService from '../services/userService';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import AddressForm, { formatAddress } from '../components/account/AddressForm';
import { ConfirmDialog, Field, Modal, Skeleton, ErrorState } from '../components/ui';
import { errorMessage, formatDate } from '../utils/format';
import { t } from '../i18n';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

const ProfileDetails = ({ user, setUser }) => {
  const [form, setForm] = useState({ firstName: user.firstName || '', lastName: user.lastName || '', phone: user.phone || '' });
  const [status, setStatus] = useState({ busy: false, msg: '', error: '' });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const dirty = form.firstName !== user.firstName || form.lastName !== user.lastName || form.phone !== user.phone;

  const save = async (e) => {
    e.preventDefault();
    setStatus({ busy: true, msg: '', error: '' });
    try {
      const res = await authService.updateProfile({ firstName: form.firstName.trim(), lastName: form.lastName.trim(), phone: form.phone.trim() });
      setUser(res.data);
      setStatus({ busy: false, msg: 'Saved', error: '' });
    } catch (err) {
      setStatus({ busy: false, msg: '', error: errorMessage(err) });
    }
  };

  return (
    <form className="card card-body stack" onSubmit={save} noValidate>
      <h2 className="card-title">{t("Personal details")}</h2>
      <div className="form-grid">
        <Field label={t("First name")} required>
          <input className="input" autoComplete="given-name" value={form.firstName} onChange={set('firstName')} />
        </Field>
        <Field label={t("Last name")} required>
          <input className="input" autoComplete="family-name" value={form.lastName} onChange={set('lastName')} />
        </Field>
        <Field label={t("Email")} hint={t("Contact us to change your email address.")}>
          <input className="input" value={user.email} readOnly disabled />
        </Field>
        <Field label={t("Mobile number")} required>
          <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} />
        </Field>
      </div>
      {status.error && (
        <p className="alert alert-danger" role="alert">
          {status.error}
        </p>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {status.msg && !dirty && (
          <span className="row text-sm" style={{ color: 'var(--color-success)', gap: 4 }} role="status">
            <Check size={16} /> {status.msg}
          </span>
        )}
        <button type="submit" className="btn btn-primary" disabled={!dirty || status.busy}>
          {status.busy && <span className="spinner" aria-hidden="true" />} Save changes
        </button>
      </div>
    </form>
  );
};

const ChangePassword = ({ onChanged }) => {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!form.currentPassword) found.currentPassword = 'Enter your current password';
    if (!PASSWORD_RULE.test(form.newPassword)) found.newPassword = 'At least 8 characters with upper- and lower-case letters and a number';
    if (form.confirm !== form.newPassword) found.confirm = 'Passwords don’t match';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setServerError('');
    try {
      await authService.changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      onChanged();
    } catch (err) {
      setServerError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form className="card card-body stack" onSubmit={submit} noValidate>
      <h2 className="card-title row" style={{ gap: 8 }}>
        <KeyRound size={20} aria-hidden="true" /> {t("Password")}
      </h2>
      <p className="text-sm muted">{t("For your security, changing your password signs you out on all devices, including this one.")}</p>
      <div className="form-grid">
        <Field label={t("Current password")} error={errors.currentPassword} className="span-2">
          <input className="input" type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} />
        </Field>
        <Field label={t("New password")} error={errors.newPassword} hint={t("At least 8 characters, with upper- and lower-case letters and a number")}>
          <input className="input" type="password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} />
        </Field>
        <Field label={t("Confirm new password")} error={errors.confirm}>
          <input className="input" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
        </Field>
      </div>
      {serverError && (
        <p className="alert alert-danger" role="alert">
          {serverError}
        </p>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} Change password
        </button>
      </div>
    </form>
  );
};

const Addresses = () => {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new' | address
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await userService.getAddresses();
      setList(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your addresses.'));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (values) => {
    try {
      if (editing === 'new') await userService.createAddress(values);
      else await userService.updateAddress(editing._id, values);
      setEditing(null);
      await load();
    } catch (err) {
      throw new Error(errorMessage(err));
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await userService.deleteAddress(deleting._id);
      setDeleting(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="addresses-heading">
      <div className="card-header">
        <h2 id="addresses-heading" className="card-title row" style={{ gap: 8 }}>
          <MapPin size={20} aria-hidden="true" /> {t("Saved addresses")}
        </h2>
        <button type="button" className="btn btn-sm" onClick={() => setEditing('new')}>
          <Plus size={15} /> {t("Add address")}
        </button>
      </div>
      <div className="card-body">
        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : list === null ? (
          <div className="stack">
            <Skeleton height={80} />
            <Skeleton height={80} />
          </div>
        ) : list.length === 0 ? (
          <p className="muted">{t("No saved addresses yet. Add one to check out faster.")}</p>
        ) : (
          <ul className="address-list">
            {list.map((a) => (
              <li key={a._id} className="address-card">
                <div>
                  <p className="row" style={{ gap: 8 }}>
                    <strong>{a.fullName}</strong>
                    {a.isDefault && <span className="badge badge-gold">{t("Default")}</span>}
                  </p>
                  <p className="text-sm muted">{formatAddress(a)}</p>
                  <p className="text-sm muted">Phone: {a.phone}</p>
                </div>
                <div className="row" style={{ gap: 4 }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(a)} aria-label={`Edit address for ${a.fullName}`}>
                    <Pencil size={15} /> {t("Edit")}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleting(a)} aria-label={`Delete address for ${a.fullName}`} style={{ color: 'var(--color-danger)' }}>
                    <Trash2 size={15} /> {t("Delete")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add address' : 'Edit address'} size="lg">
        {editing && <AddressForm initial={editing === 'new' ? undefined : editing} onSubmit={save} onCancel={() => setEditing(null)} />}
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("Delete this address?")}
        message={deleting ? formatAddress(deleting) : ''}
        confirmLabel="Delete"
        tone="danger"
        busy={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </section>
  );
};

const Profile = () => {
  usePageTitle('My account');
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();

  const afterPasswordChange = async () => {
    await logout();
    navigate('/login', { replace: true, state: { notice: 'Password changed. Please sign in with your new password.' } });
  };

  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'My account' }]} />
      <header className="page-hero" style={{ paddingBottom: 'var(--space-6)' }}>
        <h1>Hello, {user.firstName}</h1>
        <p>Member since {formatDate(user.createdAt)}</p>
      </header>

      <div className="account-layout">
        <nav className="account-shortcuts" aria-label={t("Account shortcuts")}>
          <Link to="/enquiries" className="card">
            <MessagesSquare size={22} aria-hidden="true" />
            <span>
              <strong>{t("My enquiries")}</strong>
              <span className="text-sm muted">{t("Quotes & design updates")}</span>
            </span>
          </Link>
          <Link to="/wishlist" className="card">
            <Heart size={22} aria-hidden="true" />
            <span>
              <strong>{t("Wishlist")}</strong>
              <span className="text-sm muted">{t("Saved for later")}</span>
            </span>
          </Link>
          <Link to="/notifications" className="card">
            <Bell size={22} aria-hidden="true" />
            <span>
              <strong>{t("Notifications")}</strong>
              <span className="text-sm muted">{t("Enquiry updates")}</span>
            </span>
          </Link>
        </nav>

        <div className="stack" style={{ '--stack': 'var(--space-5)' }}>
          <ProfileDetails user={user} setUser={setUser} />
          <Addresses />
          <ChangePassword onChanged={afterPasswordChange} />
        </div>
      </div>
    </div>
  );
};

export default Profile;
