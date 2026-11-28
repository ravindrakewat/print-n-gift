import React, { useEffect, useState } from 'react';
import adminService from '../../services/adminService';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { INDIAN_STATES } from '../../components/account/AddressForm';
import { ErrorState, Field, Skeleton } from '../../components/ui';
import { errorMessage } from '../../utils/format';

/** GST state codes, used to fill in the code when a state is chosen. */
const GST_STATE_CODES = {
  'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', Punjab: '03', Chandigarh: '04', Uttarakhand: '05', Haryana: '06', Delhi: '07',
  Rajasthan: '08', 'Uttar Pradesh': '09', Bihar: '10', Sikkim: '11', 'Arunachal Pradesh': '12', Nagaland: '13', Manipur: '14',
  Mizoram: '15', Tripura: '16', Meghalaya: '17', Assam: '18', 'West Bengal': '19', Jharkhand: '20', Odisha: '21', Chhattisgarh: '22',
  'Madhya Pradesh': '23', Gujarat: '24', 'Dadra and Nagar Haveli and Daman and Diu': '26', Maharashtra: '27', Karnataka: '29', Goa: '30',
  Lakshadweep: '31', Kerala: '32', 'Tamil Nadu': '33', Puducherry: '34', 'Andaman and Nicobar Islands': '35', Telangana: '36',
  'Andhra Pradesh': '37', Ladakh: '38',
};

const listToText = (a) => (Array.isArray(a) ? a.join(', ') : '');
const textToList = (s) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);

const Switch = ({ label, checked, onChange, hint }) => (
  <label className="switch">
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>
      {label}
      {hint && <span className="field-hint" style={{ display: 'block', fontWeight: 400 }}>{hint}</span>}
    </span>
  </label>
);

const AdminSettings = () => {
  const [f, setF] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, toastNode] = useToast();

  const load = async () => {
    setError('');
    try {
      const s = (await adminService.getAdminSettings()).data || {};
      const a = s.businessAddress || {};
      setF({
        storeName: s.storeName || '',
        supportEmail: s.supportEmail || '',
        supportPhone: s.supportPhone || '',
        freeShippingThreshold: s.freeShippingThreshold ?? 999,
        defaultShippingCharge: s.defaultShippingCharge ?? 50,
        minOrderValue: s.minOrderValue ?? 0,
        estimatedDispatchDays: s.estimatedDispatchDays ?? 1,
        estimatedDeliveryDays: s.estimatedDeliveryDays ?? 4,
        shippingActive: s.shippingActive !== false,
        serviceablePincodes: listToText(s.serviceablePincodes),
        excludedPincodes: listToText(s.excludedPincodes),
        codAvailable: s.codAvailable !== false,
        prepaidAvailable: s.prepaidAvailable !== false,
        legalBusinessName: s.legalBusinessName || '',
        gstin: s.gstin || '',
        addressLine1: a.addressLine1 || '',
        addressLine2: a.addressLine2 || '',
        city: a.city || '',
        state: s.stateName || a.state || '',
        pincode: a.pincode || '',
        stateCode: s.stateCode || a.stateCode || '',
        invoicePrefix: s.invoicePrefix || 'INV',
        invoiceContactEmail: s.invoiceContactEmail || '',
        invoiceContactPhone: s.invoiceContactPhone || '',
        pricesIncludeTax: s.pricesIncludeTax !== false,
      });
    } catch (err) {
      setError(errorMessage(err, 'Could not load settings.'));
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!f) return <Skeleton height={400} radius="var(--radius-md)" />;

  const set = (k) => (e) => {
    const v = e && e.target ? e.target.value : e;
    setF((p) => ({ ...p, [k]: v, ...(k === 'state' && GST_STATE_CODES[v] ? { stateCode: GST_STATE_CODES[v] } : {}) }));
  };

  const save = async (e) => {
    e.preventDefault();
    if (f.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(f.gstin.trim().toUpperCase())) {
      toast('That GSTIN doesn’t look valid (15 characters, e.g. 27ABCDE1234F1Z5).', 'error');
      return;
    }
    setBusy(true);
    try {
      await adminService.updateAdminSettings({
        storeName: f.storeName.trim(),
        supportEmail: f.supportEmail.trim(),
        supportPhone: f.supportPhone.trim(),
        freeShippingThreshold: Number(f.freeShippingThreshold) || 0,
        defaultShippingCharge: Number(f.defaultShippingCharge) || 0,
        minOrderValue: Number(f.minOrderValue) || 0,
        estimatedDispatchDays: Number(f.estimatedDispatchDays) || 0,
        estimatedDeliveryDays: Number(f.estimatedDeliveryDays) || 0,
        shippingActive: f.shippingActive,
        serviceablePincodes: textToList(f.serviceablePincodes),
        excludedPincodes: textToList(f.excludedPincodes),
        codAvailable: f.codAvailable,
        prepaidAvailable: f.prepaidAvailable,
        legalBusinessName: f.legalBusinessName.trim(),
        gstin: f.gstin.trim().toUpperCase(),
        businessAddress: {
          addressLine1: f.addressLine1.trim(),
          addressLine2: f.addressLine2.trim(),
          city: f.city.trim(),
          state: f.state,
          stateCode: f.stateCode,
          pincode: f.pincode.trim(),
          country: 'India',
        },
        stateName: f.state,
        stateCode: f.stateCode,
        invoicePrefix: f.invoicePrefix.trim().toUpperCase() || 'INV',
        invoiceContactEmail: f.invoiceContactEmail.trim(),
        invoiceContactPhone: f.invoiceContactPhone.trim(),
        pricesIncludeTax: f.pricesIncludeTax,
      });
      toast('Settings saved');
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} noValidate>
      <PageHeader title="Store settings" description="Changes apply to the storefront, checkout and new invoices immediately." />
      <div className="admin-grid-2">
        <div>
          <Panel title="Store & contact">
            <div className="form-grid">
              <Field label="Store name" className="span-2">
                <input className="input" value={f.storeName} onChange={set('storeName')} />
              </Field>
              <Field label="Support email" hint="Shown in the footer and used for password-reset help">
                <input className="input" type="email" value={f.supportEmail} onChange={set('supportEmail')} />
              </Field>
              <Field label="Support phone">
                <input className="input" type="tel" value={f.supportPhone} onChange={set('supportPhone')} />
              </Field>
            </div>
          </Panel>

          <Panel title="Delivery">
            <div className="stack">
              <Switch label="Accept orders for delivery" checked={f.shippingActive} onChange={set('shippingActive')} hint="Turn off to pause all new orders" />
              <div className="form-grid">
                <Field label="Free delivery above (₹)" hint="Shown across the store">
                  <input className="input" type="number" min="0" value={f.freeShippingThreshold} onChange={set('freeShippingThreshold')} />
                </Field>
                <Field label="Delivery charge (₹)">
                  <input className="input" type="number" min="0" value={f.defaultShippingCharge} onChange={set('defaultShippingCharge')} />
                </Field>
                <Field label="Dispatch within (days)">
                  <input className="input" type="number" min="0" value={f.estimatedDispatchDays} onChange={set('estimatedDispatchDays')} />
                </Field>
                <Field label="Delivery takes (days)">
                  <input className="input" type="number" min="0" value={f.estimatedDeliveryDays} onChange={set('estimatedDeliveryDays')} />
                </Field>
                <Field label="Minimum order (₹)" hint="0 for none">
                  <input className="input" type="number" min="0" value={f.minOrderValue} onChange={set('minOrderValue')} />
                </Field>
                <Field label="Deliver only to these pincodes" hint="Leave empty to deliver anywhere in India" className="span-2">
                  <textarea className="textarea" value={f.serviceablePincodes} onChange={set('serviceablePincodes')} placeholder="400001, 400002" />
                </Field>
                <Field label="Never deliver to these pincodes" className="span-2">
                  <textarea className="textarea" value={f.excludedPincodes} onChange={set('excludedPincodes')} />
                </Field>
              </div>
            </div>
          </Panel>
        </div>

        <div>
          <Panel title="Payments">
            <div className="stack">
              <Switch label="Online payments (Razorpay)" checked={f.prepaidAvailable} onChange={set('prepaidAvailable')} />
              <Switch label="Cash on delivery" checked={f.codAvailable} onChange={set('codAvailable')} />
            </div>
          </Panel>

          <Panel title="Invoices & GST">
            <p className="text-sm muted" style={{ marginBottom: 'var(--space-4)' }}>
              Printed on every tax invoice. Existing invoices keep the details they were issued with.
            </p>
            <div className="form-grid">
              <Field label="Legal business name" className="span-2">
                <input className="input" value={f.legalBusinessName} onChange={set('legalBusinessName')} />
              </Field>
              <Field label="GSTIN" className="span-2" hint="Leave empty if not GST-registered">
                <input className="input" value={f.gstin} onChange={set('gstin')} maxLength={15} style={{ textTransform: 'uppercase' }} />
              </Field>
              <Field label="Address line 1" className="span-2">
                <input className="input" value={f.addressLine1} onChange={set('addressLine1')} />
              </Field>
              <Field label="Address line 2" className="span-2">
                <input className="input" value={f.addressLine2} onChange={set('addressLine2')} />
              </Field>
              <Field label="City">
                <input className="input" value={f.city} onChange={set('city')} />
              </Field>
              <Field label="Pincode">
                <input className="input" inputMode="numeric" maxLength={6} value={f.pincode} onChange={set('pincode')} />
              </Field>
              <Field label="State" hint={f.stateCode ? `GST state code ${f.stateCode}` : undefined} className="span-2">
                <select className="select" value={f.state} onChange={set('state')}>
                  <option value="">Choose a state</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Invoice number prefix">
                <input className="input" value={f.invoicePrefix} onChange={set('invoicePrefix')} maxLength={8} />
              </Field>
              <div className="field" style={{ alignSelf: 'end' }}>
                <Switch label="Prices include GST" checked={f.pricesIncludeTax} onChange={set('pricesIncludeTax')} />
              </div>
              <Field label="Invoice email">
                <input className="input" type="email" value={f.invoiceContactEmail} onChange={set('invoiceContactEmail')} />
              </Field>
              <Field label="Invoice phone">
                <input className="input" type="tel" value={f.invoiceContactPhone} onChange={set('invoiceContactPhone')} />
              </Field>
            </div>
          </Panel>
        </div>
      </div>
      <div className="admin-form-actions">
        <button type="button" className="btn" onClick={load} disabled={busy}>
          Discard changes
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} Save settings
        </button>
      </div>
      {toastNode}
    </form>
  );
};

export default AdminSettings;
