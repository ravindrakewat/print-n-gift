import React, { useMemo, useState } from 'react';
import { Link2, Copy, RefreshCw, X, Plus, Check, IndianRupee } from 'lucide-react';
import { Panel } from './AdminUI';
import { WhatsAppIcon } from '../common/WhatsAppButton';
import { Field } from '../ui';
import { adminCreatePaymentLink, adminRecordPayment, adminCancelPaymentLink, adminSyncPayments } from '../../services/enquiryService';
import { errorMessage, formatDateTime, formatINR } from '../../utils/format';
import { customerWhatsappLink } from '../../utils/enquiry';
import { t } from '../../i18n';
import { BRAND } from '../../config/brand';

const PURPOSE_LABEL = { ADVANCE: 'Advance', BALANCE: 'Balance', FULL: 'Full payment', OTHER: 'Payment' };
const METHOD_LABEL = { RAZORPAY_LINK: 'Razorpay link', UPI: 'UPI', CASH: 'Cash', BANK: 'Bank transfer', OTHER: 'Other' };
const SHORT_LABEL = { ADVANCE: 'Advance', BALANCE: 'Balance', FULL: 'Full', OTHER: 'Other' };
const STATUS_TONE = { PAID: 'success', PENDING: 'warning', CANCELLED: 'danger', EXPIRED: 'danger' };

const linkMessage = (e, p) =>
  `Hi ${e.name.split(' ')[0]}, here is the secure payment link for your ${BRAND} order ${e.enquiryNumber}:\n` +
  `${PURPOSE_LABEL[p.purpose]} — ${formatINR(p.amount)}\n${p.shortUrl}\n\nYou can pay by UPI, card or net banking. Thank you!`;

/**
 * Payments for an enquiry: quote/paid/balance summary, Razorpay payment links (create, send on
 * WhatsApp, copy, cancel, refresh) and manual payments (UPI, cash, bank transfer).
 */
const EnquiryPayments = ({ enquiry: e, onChange, toast }) => {
  const quote = e.quotedAmount ?? null;
  const paid = e.amountPaid || 0;
  const balance = quote != null ? Math.max(0, quote - paid) : null;
  const payments = useMemo(() => [...(e.payments || [])].reverse(), [e.payments]);
  const hasPending = payments.some((p) => p.status === 'PENDING' && p.method === 'RAZORPAY_LINK');

  const suggestions = [
    quote && !paid && ['ADVANCE', Math.round(quote / 2), 'Advance 50%'],
    quote && !paid && ['FULL', quote, 'Full amount'],
    quote && paid > 0 && balance > 0 && ['BALANCE', balance, 'Balance'],
  ].filter(Boolean);

  const [link, setLink] = useState({ purpose: suggestions[0]?.[0] || 'FULL', amount: suggestions[0]?.[1] ? String(suggestions[0][1]) : '', days: '7' });
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({ amount: '', method: 'UPI', purpose: paid ? 'BALANCE' : 'ADVANCE', reference: '' });
  const [busy, setBusy] = useState('');
  const [copied, setCopied] = useState('');

  const run = async (key, fn, success) => {
    setBusy(key);
    try {
      const res = await fn();
      onChange(res.data);
      if (success) toast(success);
      return res.data;
    } catch (err) {
      toast(errorMessage(err), 'error');
      return null;
    } finally {
      setBusy('');
    }
  };

  const createLink = async (ev) => {
    ev.preventDefault();
    const data = await run('link', () => adminCreatePaymentLink(e.enquiryNumber, { amount: Number(link.amount), purpose: link.purpose, expiresInDays: Number(link.days) }), 'Payment link created — send it on WhatsApp');
    if (data) {
      const created = [...data.payments].reverse().find((p) => p.method === 'RAZORPAY_LINK' && p.status === 'PENDING');
      if (created) window.open(customerWhatsappLink(data.phone, linkMessage(data, created)), '_blank', 'noopener');
    }
  };

  const recordManual = async (ev) => {
    ev.preventDefault();
    const data = await run('manual', () => adminRecordPayment(e.enquiryNumber, { ...manual, amount: Number(manual.amount) }), 'Payment recorded');
    if (data) {
      setManualOpen(false);
      setManual((m) => ({ ...m, amount: '', reference: '' }));
    }
  };

  const copy = async (p) => {
    try {
      await navigator.clipboard.writeText(p.shortUrl);
      setCopied(p._id);
      setTimeout(() => setCopied(''), 1800);
    } catch (_) {
      toast('Could not copy — select the link and copy it manually.', 'error');
    }
  };

  return (
    <Panel
      title={t("Payments")}
      actions={
        hasPending ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => run('sync', () => adminSyncPayments(e.enquiryNumber), 'Payment status refreshed')} disabled={busy === 'sync'}>
            <RefreshCw size={14} className={busy === 'sync' ? 'spin' : ''} /> {t("Refresh")}
          </button>
        ) : null
      }
    >
      <dl className="pay-summary">
        <div>
          <dt>{t("Quote")}</dt>
          <dd>{quote != null ? formatINR(quote) : '—'}</dd>
        </div>
        <div>
          <dt>{t("Paid")}</dt>
          <dd className="is-paid">{formatINR(paid)}</dd>
        </div>
        <div>
          <dt>{t("Balance")}</dt>
          <dd className={balance ? 'is-due' : ''}>{balance != null ? formatINR(balance) : '—'}</dd>
        </div>
      </dl>
      {quote == null && <p className="text-xs muted">{t("Tip: save the quoted price first — then advance and balance amounts fill in automatically.")}</p>}

      <form className="pay-form" onSubmit={createLink}>
        <p className="field-label">{t("Send a Razorpay payment link")}</p>
        {suggestions.length > 0 && (
          <div className="filter-chips">
            {suggestions.map(([purpose, amount, label]) => (
              <button key={purpose} type="button" className="chip" aria-pressed={link.purpose === purpose && Number(link.amount) === amount} onClick={() => setLink((l) => ({ ...l, purpose, amount: String(amount) }))}>
                {t(label)} · {formatINR(amount)}
              </button>
            ))}
          </div>
        )}
        <div className="pay-form-row">
          <Field label={t("Amount (₹)")}>
            <input className="input" type="number" min="1" inputMode="numeric" required value={link.amount} onChange={(ev) => setLink((l) => ({ ...l, amount: ev.target.value }))} />
          </Field>
          <Field label={t("For")}>
            <select className="select" value={link.purpose} onChange={(ev) => setLink((l) => ({ ...l, purpose: ev.target.value }))}>
              {Object.entries(SHORT_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {t(l)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Valid for")}>
            <select className="select" value={link.days} onChange={(ev) => setLink((l) => ({ ...l, days: ev.target.value }))}>
              {['3', '7', '15', '30'].map((d) => (
                <option key={d} value={d}>
                  {t('{n} days', { n: d })}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy === 'link' || !Number(link.amount)}>
          {busy === 'link' ? <span className="spinner" aria-hidden="true" /> : <Link2 size={16} />} {t('Create link & send on WhatsApp')}
        </button>
        <p className="text-xs muted">{t(e.email ? 'Razorpay also sends the link by SMS and email. The order is confirmed automatically when paid.' : 'Razorpay also sends the link by SMS. The order is confirmed automatically when paid.')}</p>
      </form>

      {payments.length > 0 && (
        <ul className="pay-list">
          {payments.map((p) => (
            <li key={p._id}>
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <strong>{formatINR(p.amount)}</strong> <span className="muted text-sm">· {t(PURPOSE_LABEL[p.purpose])} · {t(METHOD_LABEL[p.method])}</span>
                  <div className="cell-sub">
                    {p.status === 'PAID' ? `Paid ${formatDateTime(p.paidAt)}` : `Created ${formatDateTime(p.createdAt)}`}
                    {p.reference && ` · Ref ${p.reference}`}
                    {p.razorpayPaymentId && ` · ${p.razorpayPaymentId}`}
                  </div>
                </div>
                <span className={`badge badge-${STATUS_TONE[p.status]}`}>{p.status === 'PENDING' ? 'Awaiting payment' : p.status.toLowerCase()}</span>
              </div>
              {p.status === 'PENDING' && p.shortUrl && (
                <div className="pay-link-actions">
                  <code className="truncate">{p.shortUrl}</code>
                  <button type="button" className="btn btn-sm btn-icon" onClick={() => copy(p)} aria-label={t("Copy link")} title={t("Copy link")}>
                    {copied === p._id ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                  <a className="btn btn-sm btn-icon btn-whatsapp" href={customerWhatsappLink(e.phone, linkMessage(e, p))} target="_blank" rel="noopener noreferrer" aria-label={t("Send on WhatsApp")} title={t("Send on WhatsApp")}>
                    <WhatsAppIcon size={15} />
                  </a>
                  <button
                    type="button"
                    className="btn btn-sm btn-icon btn-ghost"
                    aria-label={t("Cancel link")}
                    title={t("Cancel link")}
                    disabled={busy === p._id}
                    onClick={() => window.confirm(`Cancel the ${formatINR(p.amount)} payment link?`) && run(p._id, () => adminCancelPaymentLink(e.enquiryNumber, p._id), 'Payment link cancelled')}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {manualOpen ? (
        <form className="pay-form" onSubmit={recordManual}>
          <p className="field-label">{t("Record a payment you received")}</p>
          <div className="pay-form-row">
            <Field label={t("Amount (₹)")}>
              <input className="input" type="number" min="1" inputMode="numeric" required value={manual.amount} onChange={(ev) => setManual((m) => ({ ...m, amount: ev.target.value }))} />
            </Field>
            <Field label={t("Received by")}>
              <select className="select" value={manual.method} onChange={(ev) => setManual((m) => ({ ...m, method: ev.target.value }))}>
                <option value="UPI">{t("UPI")}</option>
                <option value="CASH">{t("Cash")}</option>
                <option value="BANK">{t("Bank transfer")}</option>
                <option value="OTHER">{t("Other")}</option>
              </select>
            </Field>
            <Field label={t("For")}>
              <select className="select" value={manual.purpose} onChange={(ev) => setManual((m) => ({ ...m, purpose: ev.target.value }))}>
                {Object.entries(SHORT_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {t(l)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("UPI / transaction reference")} hint={t("Optional, e.g. UTR number")}>
            <input className="input" value={manual.reference} onChange={(ev) => setManual((m) => ({ ...m, reference: ev.target.value }))} maxLength={120} />
          </Field>
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy === 'manual' || !Number(manual.amount)}>
              <IndianRupee size={15} /> {t("Save payment")}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setManualOpen(false)}>
              {t("Cancel")}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn-sm btn-block" onClick={() => setManualOpen(true)}>
          <Plus size={14} /> {t("Record UPI / cash payment")}
        </button>
      )}
    </Panel>
  );
};

export default EnquiryPayments;
