import React, { useEffect, useState } from 'react';
import { Modal, Field } from '../ui';
import { INDIAN_STATES } from '../account/AddressForm';
import { createParty, updateParty, recordBillPayment } from '../../services/billingService';
import { errorMessage, formatINR } from '../../utils/format';
import { PAY_METHODS, todayKey } from '../../utils/billing';
import { readDraft, writeDraft, clearDraft } from '../../utils/drafts';
import { useT } from '../../i18n';

export const emptyParty = () => ({ name: '', phone: '', firmName: '', gstin: '', state: 'Madhya Pradesh', city: '', addressLine1: '', pincode: '', email: '' });

/** Customer fields shared by the bill form and the customer account form. */
export const PartyFields = ({ value, onChange, more = true }) => {
  const { t } = useT();
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const stateOptions = value.state && !INDIAN_STATES.includes(value.state) ? [value.state, ...INDIAN_STATES] : INDIAN_STATES;
  return (
    <div className="form-grid">
      <Field label="Customer name" required>
        <input className="input" value={value.name} onChange={set('name')} autoComplete="off" maxLength={100} />
      </Field>
      <Field label="Mobile number">
        <input className="input" type="tel" inputMode="numeric" value={value.phone} onChange={set('phone')} placeholder="98765 43210" maxLength={14} />
      </Field>
      <Field label="Firm / shop name" hint="Optional — printed on the bill">
        <input className="input" value={value.firmName} onChange={set('firmName')} maxLength={120} />
      </Field>
      <Field label="Customer GSTIN" hint="Only for business customers who want GST credit">
        <input className="input" value={value.gstin} onChange={set('gstin')} maxLength={15} style={{ textTransform: 'uppercase' }} />
      </Field>
      {more && (
        <>
          <Field label="Address" className="span-2">
            <input className="input" value={value.addressLine1} onChange={set('addressLine1')} maxLength={200} />
          </Field>
          <Field label="City">
            <input className="input" value={value.city} onChange={set('city')} maxLength={80} />
          </Field>
          <Field label="Pincode">
            <input className="input" inputMode="numeric" value={value.pincode} onChange={set('pincode')} maxLength={6} />
          </Field>
          <Field label="State" hint="Decides CGST + SGST or IGST">
            <select className="select" value={value.state} onChange={set('state')}>
              <option value="">{t('Choose a state')}</option>
              {stateOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Email">
            <input className="input" type="email" value={value.email} onChange={set('email')} maxLength={120} />
          </Field>
        </>
      )}
    </div>
  );
};

/** Add or edit a customer account, including the opening balance (old dues). */
export const PartyModal = ({ open, party, onClose, onSaved }) => {
  const { t } = useT();
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setF(
      party
        ? {
            name: party.name || '',
            phone: party.phone || '',
            firmName: party.firmName || '',
            gstin: party.gstin || '',
            state: party.state || '',
            city: party.city || '',
            addressLine1: party.addressLine1 || '',
            pincode: party.pincode || '',
            email: party.email || '',
            openingBalance: party.openingBalance ? String(party.openingBalance) : '',
            notes: party.notes || '',
          }
        : { ...emptyParty(), openingBalance: '', notes: '' }
    );
  }, [open, party]);

  if (!open || !f) return null;
  const save = async (e) => {
    e.preventDefault();
    if (f.name.trim().length < 2) return setError(t('Enter the customer name.'));
    setBusy(true);
    setError('');
    try {
      const body = { ...f, openingBalance: f.openingBalance === '' ? 0 : Number(f.openingBalance) };
      const res = party ? await updateParty(party._id, body) : await createParty(body);
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={party ? 'Edit customer' : 'New customer'}
      size="lg"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="submit" form="party-form" className="btn btn-primary" disabled={busy}>
            {busy && <span className="spinner" aria-hidden="true" />} {t('Save customer')}
          </button>
        </>
      }
    >
      <form id="party-form" onSubmit={save} noValidate className="stack">
        <PartyFields value={f} onChange={setF} />
        <div className="form-grid">
          <Field label="Opening balance (₹)" hint="Old dues before using this system. Use minus (−) for an advance they have paid.">
            <input className="input" type="number" inputMode="decimal" step="0.01" value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} placeholder="0" />
          </Field>
          <Field label="Notes" hint="Only for the team">
            <input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={1000} />
          </Field>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
};

/** Record money received: for one bill, or on the customer's account. */
export const PaymentModal = ({ open, onClose, onSaved, bill = null, party = null }) => {
  const { t } = useT();
  const due = bill ? bill.balance : party ? Math.max(0, party.balance || 0) : 0;
  const [f, setF] = useState({ amount: '', method: 'UPI', date: todayKey(), reference: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [restored, setRestored] = useState(false);
  const draftKey = `payment:${bill?._id || party?._id || ''}`;

  useEffect(() => {
    if (open) {
      // An entry left half-typed (power cut, closed tab) comes back for 7 days.
      const d = readDraft(draftKey, 7 * 24 * 60 * 60 * 1000);
      setF(d?.form || { amount: due > 0 ? String(due) : '', method: 'UPI', date: todayKey(), reference: '', note: '' });
      setRestored(Boolean(d?.form));
      setError('');
    }
  }, [open, due]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    if (f.reference || f.note || (f.amount && Number(f.amount) !== due)) writeDraft(draftKey, { form: f });
  }, [f]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    clearDraft(draftKey);
    onClose();
  };

  if (!open) return null;
  const amount = Number(f.amount);
  const save = async (e) => {
    e.preventDefault();
    if (!(amount > 0)) return setError(t('Enter the amount received.'));
    setBusy(true);
    setError('');
    try {
      const res = await recordBillPayment({ ...f, amount, ...(bill ? { bill: bill._id } : { party: party._id }) });
      clearDraft(draftKey);
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const name = bill ? bill.partySnapshot?.name : party?.name;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record payment"
      footer={
        <>
          <button type="button" className="btn" onClick={close}>
            {t('Cancel')}
          </button>
          <button type="submit" form="pay-form" className="btn btn-primary" disabled={busy}>
            {busy && <span className="spinner" aria-hidden="true" />} {t('Save payment')}
          </button>
        </>
      }
    >
      <form id="pay-form" onSubmit={save} noValidate className="stack">
        {restored && <p className="text-xs muted">{t('Your unsaved entry was restored.')}</p>}
        <p className="text-sm muted">
          {bill ? t('For bill {number} · {name}', { number: bill.billNumber, name }) : t('On account · {name}', { name })}
          {due > 0 && <> · {t('Due: {amount}', { amount: formatINR(due) })}</>}
        </p>
        <div className="form-grid">
          <Field label="Amount received (₹)" required>
            <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Field>
          <Field label="Date">
            <input className="input" type="date" value={f.date} max={todayKey()} onChange={(e) => setF({ ...f, date: e.target.value })} />
          </Field>
        </div>
        <fieldset className="bill-chips">
          <legend className="field-label">{t('Paid by')}</legend>
          {PAY_METHODS.filter(([m]) => m !== 'RAZORPAY').map(([m, label]) => (
            <label key={m} className={`bill-chip ${f.method === m ? 'is-on' : ''}`}>
              <input type="radio" name="pay-method" value={m} checked={f.method === m} onChange={() => setF({ ...f, method: m })} />
              {t(label)}
            </label>
          ))}
        </fieldset>
        <div className="form-grid">
          <Field label="Reference" hint="UPI ref. / cheque no. (optional)">
            <input className="input" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} maxLength={120} />
          </Field>
          <Field label="Note">
            <input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={300} />
          </Field>
        </div>
        {amount > due && due > 0 && <p className="text-sm muted">{t('The extra {amount} will go to older bills, or stay as advance.', { amount: formatINR(amount - due) })}</p>}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
};
