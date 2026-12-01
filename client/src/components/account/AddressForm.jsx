import React, { useState } from 'react';
import { Field } from '../ui';
import { t } from '../../i18n';

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const EMPTY = { fullName: '', phone: '', addressLine1: '', addressLine2: '', area: '', landmark: '', city: '', state: '', pincode: '', isDefault: false };

const validate = (a) => {
  const e = {};
  if (!a.fullName.trim()) e.fullName = 'Enter the recipient’s name';
  if (!/^[6-9]\d{9}$/.test(a.phone.replace(/[\s-]/g, '').replace(/^(\+91|0)/, ''))) e.phone = 'Enter a 10-digit mobile number';
  if (!a.addressLine1.trim()) e.addressLine1 = 'Enter the house / flat and street';
  if (!a.city.trim()) e.city = 'Enter the city';
  if (!a.state) e.state = 'Choose a state';
  if (!/^\d{6}$/.test(a.pincode.trim())) e.pincode = 'Enter a 6-digit pincode';
  return e;
};

/**
 * Address form shared by checkout and the profile page.
 * onSubmit(values) should throw on failure; server field errors are shown above the buttons.
 */
const AddressForm = ({ initial, onSubmit, onCancel, submitLabel = 'Save address' }) => {
  const [values, setValues] = useState({ ...EMPTY, ...(initial || {}) });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setValues((prev) => ({ ...prev, [k]: v }));
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length) {
      e.currentTarget.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    setServerError('');
    try {
      await onSubmit({ ...values, pincode: values.pincode.trim() });
    } catch (err) {
      setServerError(err?.message || 'Could not save the address.');
    } finally {
      setBusy(false);
    }
  };

  const stateOptions = values.state && !INDIAN_STATES.includes(values.state) ? [values.state, ...INDIAN_STATES] : INDIAN_STATES;

  return (
    <form onSubmit={submit} noValidate className="stack" style={{ '--stack': 'var(--space-4)' }}>
      <div className="form-grid">
        <Field label={t("Full name")} required error={errors.fullName}>
          <input className="input" autoComplete="name" value={values.fullName} onChange={set('fullName')} />
        </Field>
        <Field label={t("Mobile number")} required error={errors.phone}>
          <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={values.phone} onChange={set('phone')} />
        </Field>
        <Field label={t("House / flat, street")} required error={errors.addressLine1} className="span-2">
          <input className="input" autoComplete="address-line1" value={values.addressLine1} onChange={set('addressLine1')} />
        </Field>
        <Field label={t("Apartment, building (optional)")} className="span-2">
          <input className="input" autoComplete="address-line2" value={values.addressLine2} onChange={set('addressLine2')} />
        </Field>
        <Field label={t("Area / locality")}>
          <input className="input" value={values.area} onChange={set('area')} />
        </Field>
        <Field label={t("Landmark")}>
          <input className="input" value={values.landmark} onChange={set('landmark')} />
        </Field>
        <Field label={t("City")} required error={errors.city}>
          <input className="input" autoComplete="address-level2" value={values.city} onChange={set('city')} />
        </Field>
        <Field label={t("Pincode")} required error={errors.pincode}>
          <input className="input" inputMode="numeric" maxLength={6} autoComplete="postal-code" value={values.pincode} onChange={set('pincode')} />
        </Field>
        <Field label={t("State")} required error={errors.state} className="span-2">
          <select className="select" autoComplete="address-level1" value={values.state} onChange={set('state')}>
            <option value="">{t("Choose a state")}</option>
            {stateOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="check">
        <input type="checkbox" checked={values.isDefault} onChange={set('isDefault')} /> {t("Make this my default address")}
      </label>
      {serverError && (
        <p className="alert alert-danger" role="alert">
          {serverError}
        </p>
      )}
      <div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            {t("Cancel")}
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} {submitLabel}
        </button>
      </div>
    </form>
  );
};

export const formatAddress = (a) =>
  [a.addressLine1, a.addressLine2, a.area, a.landmark && `Near ${a.landmark}`, a.city, a.state && `${a.state} ${a.pincode}`]
    .filter(Boolean)
    .join(', ');

export default AddressForm;
