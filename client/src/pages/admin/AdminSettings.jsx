import React, { useEffect, useState } from 'react';
import adminService from '../../services/adminService';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { INDIAN_STATES } from '../../components/account/AddressForm';
import { ErrorState, Field, Skeleton } from '../../components/ui';
import { errorMessage } from '../../utils/format';
import { Plus, Trash2, Users } from 'lucide-react';
import { useT } from '../../i18n';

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

const Switch = ({ label, checked, onChange, hint }) => {
  const { t } = useT();
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {t(label)}
        {hint && <span className="field-hint" style={{ display: 'block', fontWeight: 400 }}>{t(hint)}</span>}
      </span>
    </label>
  );
};

/** Installation teams: name, leader and leader's mobile (job cards go to this number on WhatsApp). */
const TeamsPanel = ({ teams, onChange }) => {
  const { t } = useT();
  const update = (i, k, v) => onChange(teams.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div id="teams">
      <Panel title="Installation teams">
        <p className="text-sm muted" style={{ marginBottom: 'var(--space-3)' }}>
          {t('Add each team and its leader’s mobile. On an order you pick the team, and the job card (address, map, size, date) goes to the leader on WhatsApp.')}
        </p>
        <div className="stack">
          {teams.map((team, i) => (
            <div key={team._id || `new-${i}`} className="work-box">
              <div className="row-between">
                <p className="work-box-title">
                  <Users size={15} aria-hidden="true" /> {team.name || t('Team {n}', { n: i + 1 })}
                </p>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => onChange(teams.filter((_, j) => j !== i))} aria-label={t('Remove team')}>
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="form-grid">
                <Field label="Team name" required>
                  <input className="input" value={team.name} maxLength={60} onChange={(e) => update(i, 'name', e.target.value)} placeholder={t('e.g. Team A')} />
                </Field>
                <Field label="Leader name">
                  <input className="input" value={team.leaderName} maxLength={80} onChange={(e) => update(i, 'leaderName', e.target.value)} />
                </Field>
                <Field label="Leader mobile (WhatsApp)">
                  <input className="input" type="tel" inputMode="tel" value={team.leaderPhone} maxLength={16} onChange={(e) => update(i, 'leaderPhone', e.target.value)} placeholder="98765 43210" />
                </Field>
                <Field label="Members" hint="Optional, e.g. Raju, Sonu, Amit">
                  <input className="input" value={team.members} maxLength={300} onChange={(e) => update(i, 'members', e.target.value)} />
                </Field>
              </div>
            </div>
          ))}
          <button type="button" className="btn btn-sm" onClick={() => onChange([...teams, { name: '', leaderName: '', leaderPhone: '', members: '' }])} style={{ alignSelf: 'flex-start' }}>
            <Plus size={15} /> {t('Add team')}
          </button>
        </div>
      </Panel>
    </div>
  );
};

const AdminSettings = () => {
  const { t } = useT();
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
        whatsappNumber: s.whatsappNumber || '',
        enquiryResponseHours: s.enquiryResponseHours ?? 24,
        enquiryAlertEmail: s.enquiryAlertEmail || '',
        metaPixelId: s.metaPixelId || '',
        instagram: s.socialLinks?.instagram || '',
        facebook: s.socialLinks?.facebook || '',
        youtube: s.socialLinks?.youtube || '',
        linkedin: s.socialLinks?.linkedin || '',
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
        billing: {
          upiId: s.billing?.upiId || '',
          bankName: s.billing?.bankName || '',
          accountName: s.billing?.accountName || '',
          accountNumber: s.billing?.accountNumber || '',
          ifsc: s.billing?.ifsc || '',
          branch: s.billing?.branch || '',
          onlinePay: s.billing?.onlinePay !== false,
          taxPrefix: s.billing?.taxPrefix || 'PNG',
          billPrefix: s.billing?.billPrefix || 'PNGB',
          defaultGstRate: String(s.billing?.defaultGstRate ?? 18),
          terms: s.billing?.terms ?? '',
        },
        teams: (s.teams || []).map((x) => ({ _id: x._id, name: x.name || '', leaderName: x.leaderName || '', leaderPhone: x.leaderPhone || '', members: x.members || '' })),
      });
    } catch (err) {
      setError(errorMessage(err, 'Could not load settings.'));
    }
  };

  useEffect(() => {
    load();
  }, []);
  // Opened from a "Teams" link: scroll to the teams section once loaded.
  useEffect(() => {
    if (f && window.location.hash === '#teams') document.getElementById('teams')?.scrollIntoView({ behavior: 'smooth' });
  }, [Boolean(f)]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!f) return <Skeleton height={400} radius="var(--radius-md)" />;

  const set = (k) => (e) => {
    const v = e && e.target ? e.target.value : e;
    setF((p) => ({ ...p, [k]: v, ...(k === 'state' && GST_STATE_CODES[v] ? { stateCode: GST_STATE_CODES[v] } : {}) }));
  };

  const setBilling = (k) => (e) => setF((p) => ({ ...p, billing: { ...p.billing, [k]: e.target.value } }));

  const save = async (e) => {
    e.preventDefault();
    const waDigits = f.whatsappNumber.replace(/\D/g, '');
    if (waDigits && !(waDigits.length === 10 || (waDigits.length === 12 && waDigits.startsWith('91')))) {
      toast('Enter the WhatsApp number as 10 digits, e.g. 98765 43210.', 'error');
      return;
    }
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
        whatsappNumber: f.whatsappNumber.trim(),
        enquiryResponseHours: Math.min(168, Math.max(1, Number(f.enquiryResponseHours) || 24)),
        enquiryAlertEmail: f.enquiryAlertEmail.trim(),
        metaPixelId: f.metaPixelId.trim(),
        socialLinks: { instagram: f.instagram.trim(), facebook: f.facebook.trim(), youtube: f.youtube.trim(), linkedin: f.linkedin.trim() },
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
        billing: { ...f.billing, defaultGstRate: Number(f.billing.defaultGstRate) },
        teams: f.teams.filter((x) => x.name.trim() || x.leaderPhone.trim()),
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
      <PageHeader title="Store settings" description="Changes apply to the storefront, enquiries and new invoices immediately." />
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

          <Panel title="Enquiries & WhatsApp">
            <div className="form-grid">
              <Field label="WhatsApp business number" hint="10-digit mobile. Shows a “Chat on WhatsApp” button across the store.">
                <input className="input" type="tel" inputMode="tel" value={f.whatsappNumber} onChange={set('whatsappNumber')} placeholder="98765 43210" />
              </Field>
              <Field label="We reply within (hours)" hint="Promised to customers after they send an enquiry">
                <input className="input" type="number" min="1" max="168" value={f.enquiryResponseHours} onChange={set('enquiryResponseHours')} />
              </Field>
              <Field label="Send new-enquiry alerts to" hint="Email for instant alerts (needs SMTP settings on the server). Defaults to the support email." className="span-2">
                <input className="input" type="email" value={f.enquiryAlertEmail} onChange={set('enquiryAlertEmail')} placeholder={f.supportEmail || 'team@yourdomain.in'} />
              </Field>
            </div>
          </Panel>

          <Panel title="Meta ads (Facebook & Instagram)">
            <Field label="Meta Pixel ID" hint="From Meta Events Manager → Data sources. Tracks page views, product views, quote list adds, WhatsApp clicks and enquiries (as Leads). Leave empty to turn off.">
              <input className="input" inputMode="numeric" value={f.metaPixelId} onChange={set('metaPixelId')} placeholder="e.g. 123456789012345" />
            </Field>
            <p className="text-xs muted" style={{ marginTop: 'var(--space-3)' }}>
              {t('Tip: add UTM tags to your ad links (e.g. ?utm_source=facebook&utm_campaign=diwali) — each enquiry then shows which ad it came from.')}
            </p>
          </Panel>

          <Panel title="Social media">
            <p className="text-sm muted" style={{ marginBottom: 'var(--space-3)' }}>{t('Full links, e.g. https://instagram.com/yourpage. Icons appear in the store footer.')}</p>
            <div className="form-grid">
              {[['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube'], ['linkedin', 'LinkedIn']].map(([k, label]) => (
                <Field key={k} label={label}>
                  <input className="input" type="url" inputMode="url" value={f[k]} onChange={set(k)} placeholder="https://" />
                </Field>
              ))}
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
          <TeamsPanel teams={f.teams} onChange={(teams) => setF((p) => ({ ...p, teams }))} />

          <Panel title="Payments">
            <div className="stack">
              <Switch label="Online payments (Razorpay)" checked={f.prepaidAvailable} onChange={set('prepaidAvailable')} />
              <Switch label="Cash on delivery" checked={f.codAvailable} onChange={set('codAvailable')} />
            </div>
          </Panel>

          <Panel title="Bills — payment details & numbering">
            <p className="text-sm muted" style={{ marginBottom: 'var(--space-4)' }}>
              {t('Printed on every bill with a UPI QR code, so customers can pay straight away.')}
            </p>
            <div className="form-grid">
              <Field label="UPI ID" hint="e.g. printngift@okhdfcbank — used for the QR code" className="span-2">
                <input className="input" value={f.billing.upiId} onChange={setBilling('upiId')} autoCapitalize="none" />
              </Field>
              <Field label="Bank name">
                <input className="input" value={f.billing.bankName} onChange={setBilling('bankName')} />
              </Field>
              <Field label="Branch">
                <input className="input" value={f.billing.branch} onChange={setBilling('branch')} />
              </Field>
              <Field label="Account name" className="span-2">
                <input className="input" value={f.billing.accountName} onChange={setBilling('accountName')} />
              </Field>
              <Field label="Account number">
                <input className="input" inputMode="numeric" value={f.billing.accountNumber} onChange={setBilling('accountNumber')} />
              </Field>
              <Field label="IFSC">
                <input className="input" value={f.billing.ifsc} onChange={setBilling('ifsc')} maxLength={11} style={{ textTransform: 'uppercase' }} />
              </Field>
              <Field label="GST bill number prefix" hint={`e.g. ${f.billing.taxPrefix || 'PNG'}/26-27/0001`}>
                <input className="input" value={f.billing.taxPrefix} onChange={setBilling('taxPrefix')} maxLength={6} style={{ textTransform: 'uppercase' }} />
              </Field>
              <Field label="Non-GST bill number prefix" hint={`e.g. ${f.billing.billPrefix || 'PNGB'}/26-27/0001`}>
                <input className="input" value={f.billing.billPrefix} onChange={setBilling('billPrefix')} maxLength={6} style={{ textTransform: 'uppercase' }} />
              </Field>
              <Field label="Default GST rate for new lines">
                <select className="select" value={f.billing.defaultGstRate} onChange={setBilling('defaultGstRate')}>
                  {['0', '5', '12', '18', '28'].map((r) => (
                    <option key={r} value={r}>
                      {r}%
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Terms printed on bills" className="span-2">
                <textarea className="textarea" rows={3} value={f.billing.terms} onChange={setBilling('terms')} maxLength={1500} />
              </Field>
            </div>
            <div style={{ marginTop: 'var(--space-4)' }}>
              <Switch
                label="Show “Pay online” on bills and statements"
                hint="Customers pay by UPI, card or net banking through Razorpay; the payment is recorded automatically with a receipt. Razorpay charges a fee per payment."
                checked={f.billing.onlinePay}
                onChange={(v) => setF({ ...f, billing: { ...f.billing, onlinePay: v } })}
              />
            </div>
          </Panel>

          <Panel title="Invoices & GST">
            <p className="text-sm muted" style={{ marginBottom: 'var(--space-4)' }}>
              {t('Printed on every tax invoice. Existing invoices keep the details they were issued with.')}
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
                  <option value="">{t('Choose a state')}</option>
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
          {t('Discard changes')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} {t('Save settings')}
        </button>
      </div>
      {toastNode}
    </form>
  );
};

export default AdminSettings;
