import React, { useEffect, useState } from 'react';
import { Link2, RefreshCw, XCircle, FileText, Eye, IndianRupee, Pencil, Ban, Send, Wallet, UserPlus, Trash2, Clock, Globe, Download, Receipt } from 'lucide-react';
import { Modal, Field, Skeleton } from '../ui';
import { WhatsAppIcon } from '../common/WhatsAppButton';
import { createPayLink, cancelPayLink, syncPayLinks, listActivity, logShare, downloadReceiptPdf } from '../../services/billingService';
import { errorMessage, formatDate, formatDateTime, formatINR } from '../../utils/format';
import { copyText, payLinkWhatsapp, receiptLink, receiptWhatsapp, METHOD_LABEL } from '../../utils/billing';
import { useT } from '../../i18n';
import { BRAND } from '../../config/brand';

/* ─── Activity history ──────────────────────────────────── */

const SHARE_TEXT = {
  WHATSAPP: 'Sent on WhatsApp',
  LINK: 'Link copied / shared',
  REMINDER: 'Payment reminder sent on WhatsApp',
  STATEMENT: 'Statement sent on WhatsApp',
  RECEIPT: 'Receipt sent to the customer',
  PAY_LINK: 'Payment link sent on WhatsApp',
  PDF: 'PDF downloaded',
  PRINT: 'Printed',
};
const GATEWAY = { upi: 'UPI', card: 'Card', netbanking: 'Net banking', wallet: 'Wallet' };

const ICON = {
  PARTY_CREATED: UserPlus,
  PARTY_UPDATED: Pencil,
  BILL_CREATED: FileText,
  BILL_UPDATED: Pencil,
  BILL_CANCELLED: Ban,
  PAYMENT_RECORDED: IndianRupee,
  PAYMENT_ONLINE: Globe,
  PAYMENT_VOIDED: Trash2,
  LINK_CREATED: Link2,
  PAY_STARTED: Wallet,
  LINK_CANCELLED: XCircle,
  LINK_EXPIRED: Clock,
  BILL_VIEWED: Eye,
  STATEMENT_VIEWED: Eye,
  RECEIPT_VIEWED: Eye,
  SHARED: Send,
};

/** One line of history in the shop's words (translated), with details underneath. */
const describe = (a, t) => {
  const m = a.meta || {};
  const amount = m.amount != null ? formatINR(m.amount) : '';
  const bill = m.billNumber || '';
  switch (a.type) {
    case 'PARTY_CREATED':
      return [t('Customer account opened'), m.openingBalance ? t('Opening balance {amount}', { amount: formatINR(m.openingBalance) }) : ''];
    case 'PARTY_UPDATED':
      return [t('Customer details changed'), (m.changes || []).map((c) => `${t(c.field)}: ${c.from || '—'} → ${c.to || '—'}`).join(' · ')];
    case 'BILL_CREATED':
      return [t('Bill {number} made · {amount}', { number: bill, amount: formatINR(m.total) }), m.enquiryNumber ? t('From order {number}', { number: m.enquiryNumber }) : ''];
    case 'BILL_UPDATED':
      return [t('Bill {number} edited', { number: bill }), (m.changes || []).map((c) => (c.from || c.to ? `${t(c.field)}: ${c.field === 'Total' ? `${formatINR(c.from)} → ${formatINR(c.to)}` : `${c.from || '—'} → ${c.to || '—'}`}` : t(c.field))).join(' · ')];
    case 'BILL_CANCELLED':
      return [t('Bill {number} cancelled', { number: bill }), m.reason || ''];
    case 'PAYMENT_RECORDED':
      return [
        t('{amount} received · {method}', { amount, method: t(METHOD_LABEL[m.method] || m.method || '') }),
        [m.receiptNumber && t('Receipt {number}', { number: m.receiptNumber }), m.reference, m.enquiryNumber && t('From order {number}', { number: m.enquiryNumber }), m.bills?.length ? t('For {bills}', { bills: m.bills.join(', ') }) : m.billNumber ? t('For {bills}', { bills: m.billNumber }) : '', m.advance > 0 ? t('{amount} advance', { amount: formatINR(m.advance) }) : '']
          .filter(Boolean)
          .join(' · '),
      ];
    case 'PAYMENT_ONLINE':
      return [
        t('{amount} paid online', { amount }),
        [GATEWAY[m.gatewayMethod] || m.gatewayMethod, m.vpa || (m.cardLast4 ? `•••• ${m.cardLast4}` : m.bank), m.receiptNumber && t('Receipt {number}', { number: m.receiptNumber }), m.paymentId, m.bills?.length ? t('For {bills}', { bills: m.bills.join(', ') }) : '', m.fee ? t('Razorpay fee {amount}', { amount: formatINR(m.fee) }) : '']
          .filter(Boolean)
          .join(' · '),
      ];
    case 'PAYMENT_VOIDED':
      return [t('Payment of {amount} removed', { amount }), [m.receiptNumber, m.reason].filter(Boolean).join(' · ')];
    case 'LINK_CREATED':
      return [t('Payment link made for {amount}', { amount }), [bill, m.sms ? t('Sent by SMS') : '', m.url].filter(Boolean).join(' · ')];
    case 'PAY_STARTED':
      return [t('Customer started paying {amount} online', { amount }), bill];
    case 'LINK_CANCELLED':
      return [t('Payment link for {amount} cancelled', { amount }), bill];
    case 'LINK_EXPIRED':
      return [t('Payment link for {amount} expired unpaid', { amount }), bill];
    case 'BILL_VIEWED':
      return [t('Customer opened bill {number}', { number: bill }), ''];
    case 'STATEMENT_VIEWED':
      return [t('Customer opened the account statement'), ''];
    case 'RECEIPT_VIEWED':
      return [t('Customer opened receipt {number}', { number: m.receiptNumber || '' }), ''];
    case 'SHARED':
      return [t(SHARE_TEXT[m.channel] || 'Shared'), [bill, m.receiptNumber].filter(Boolean).join(' · ')];
    default:
      return [a.message, ''];
  }
};

/** Newest-first history for a bill or a customer account. Reloads when `version` changes. */
export const ActivityList = ({ bill, party, version = 0 }) => {
  const { t } = useT();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    listActivity(bill ? { bill } : { party })
      .then((r) => alive && setRows(r.data))
      .catch((err) => alive && setError(errorMessage(err, 'Could not load the history.')));
    return () => {
      alive = false;
    };
  }, [bill, party, version]);

  if (error) return <p className="text-sm muted activity-empty">{error}</p>;
  if (!rows) return <Skeleton height={120} />;
  if (rows.length === 0) return <p className="text-sm muted activity-empty">{t('Nothing yet.')}</p>;
  const shown = all ? rows : rows.slice(0, 12);
  return (
    <>
      <ol className="activity-list">
        {shown.map((a) => {
          const Icon = ICON[a.type] || FileText;
          const [title, detail] = describe(a, t);
          return (
            <li key={a._id} className={`activity-item is-${a.by.toLowerCase()} type-${a.type.toLowerCase()}`}>
              <span className="activity-icon" aria-hidden="true">
                <Icon size={15} />
              </span>
              <div className="activity-body">
                <strong>{title}</strong>
                {detail && <span className="activity-detail">{detail}</span>}
                <span className="activity-when">
                  {formatDateTime(a.createdAt)} · {a.by === 'CUSTOMER' ? t('Customer') : a.by === 'SYSTEM' ? t('Automatic') : a.byName}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {rows.length > 12 && (
        <button type="button" className="btn btn-ghost btn-sm activity-more" onClick={() => setAll(!all)}>
          {all ? t('Show less') : t('Show all ({count})', { count: rows.length })}
        </button>
      )}
    </>
  );
};

/* ─── Payment links ─────────────────────────────────────── */

/**
 * Make a Razorpay payment link for a bill (its balance) or an account (any amount), then
 * send it on WhatsApp or copy it.
 */
export const PayLinkModal = ({ open, onClose, onDone, bill = null, party = null, storeName = BRAND }) => {
  const { t } = useT();
  const due = bill ? bill.balance : Math.max(0, party?.balance || 0);
  const phone = bill ? bill.partySnapshot?.phone : party?.phone;
  const name = bill ? bill.partySnapshot?.name : party?.name;
  const [f, setF] = useState({ amount: '', days: '15', sms: false });
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setF({ amount: due > 0 ? String(due) : '', days: '15', sms: false });
      setLink(null);
      setError('');
    }
  }, [open, due]);

  if (!open) return null;
  const make = async (e) => {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!(amount >= 1)) return setError(t('Enter an amount of at least ₹1.'));
    setBusy(true);
    setError('');
    try {
      const res = await createPayLink({ ...(bill ? { bill: bill._id } : { party: party._id }), amount, expiresInDays: Number(f.days), notifySms: f.sms });
      setLink(res.data);
      onDone?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const wa = link ? payLinkWhatsapp({ phone, name, amount: link.amount, url: link.shortUrl, billNumber: bill?.billNumber }, storeName) : '';
  const shareBody = { ...(bill ? { bill: bill._id } : { party: party._id }), amount: link?.amount };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Online payment link"
      footer={
        link ? (
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {t('Done')}
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={onClose}>
              {t('Cancel')}
            </button>
            <button type="submit" form="paylink-form" className="btn btn-primary" disabled={busy}>
              {busy && <span className="spinner" aria-hidden="true" />} {t('Make link')}
            </button>
          </>
        )
      }
    >
      {link ? (
        <div className="stack paylink-ready">
          <p>
            {t('Link for {amount} is ready. When the customer pays, the payment is recorded here automatically with a receipt.', { amount: formatINR(link.amount) })}
          </p>
          <div className="paylink-url">
            <code>{link.shortUrl}</code>
          </div>
          <div className="bill-actions">
            {wa && (
              <a className="btn btn-whatsapp" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => logShare({ ...shareBody, channel: 'PAY_LINK' })}>
                <WhatsAppIcon size={17} /> {t('Send on WhatsApp')}
              </a>
            )}
            <button
              type="button"
              className="btn"
              onClick={async () => {
                if (await copyText(link.shortUrl)) setError('');
                logShare({ ...shareBody, channel: 'PAY_LINK' });
              }}
            >
              <Link2 size={17} /> {t('Copy link')}
            </button>
          </div>
          {link.reused && <p className="text-xs muted">{t('An unpaid link for the same amount already existed, so it was used again.')}</p>}
        </div>
      ) : (
        <form id="paylink-form" onSubmit={make} noValidate className="stack">
          <p className="text-sm muted">
            {bill ? t('For bill {number} · {name}', { number: bill.billNumber, name }) : t('On account · {name}', { name })}
            {due > 0 && <> · {t('Due: {amount}', { amount: formatINR(due) })}</>}
          </p>
          <div className="form-grid">
            <Field label="Amount (₹)" required hint={bill ? 'Up to the bill balance' : 'Any amount — more than due is kept as advance'}>
              <input className="input" type="number" inputMode="decimal" step="0.01" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
            </Field>
            <Field label="Link valid for">
              <select className="select" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })}>
                {['3', '7', '15', '30', '60'].map((d) => (
                  <option key={d} value={d}>
                    {t('{count} days', { count: d })}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {phone && (
            <label className="switch">
              <input type="checkbox" checked={f.sms} onChange={(e) => setF({ ...f, sms: e.target.checked })} />
              <span>{t('Razorpay also sends the link by SMS / email, with reminders')}</span>
            </label>
          )}
          <p className="text-xs muted">{t('Customer can pay by UPI, card or net banking. Razorpay charges its fee on online payments.')}</p>
        </form>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
};

const LINK_STATUS = { PENDING: ['Waiting for payment', 'warning'], PAID: ['Paid', 'success'], EXPIRED: ['Expired', 'info'], CANCELLED: ['Cancelled', 'info'] };

/** Payment links sent for a bill / account, with "Check status" and cancel. */
export const PayLinksList = ({ links = [], bill = null, party = null, phone, name, storeName, onChange, toast }) => {
  const { t } = useT();
  const [busy, setBusy] = useState('');
  if (!links.length) return null;
  const pending = links.some((l) => l.status === 'PENDING');
  const check = async () => {
    setBusy('sync');
    try {
      const r = await syncPayLinks(bill ? { bill: bill._id } : { party: party._id });
      toast(r.data.paid ? t('{count} payment(s) received and recorded', { count: r.data.paid }) : t('No new payment yet'));
      await onChange();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };
  const cancel = async (l) => {
    setBusy(l._id);
    try {
      await cancelPayLink(l._id);
      toast('Payment link cancelled');
      await onChange();
    } catch (err) {
      toast(errorMessage(err), 'error');
      await onChange();
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="paylinks">
      <div className="paylinks-head">
        <span className="bill-label">{t('Online payment links')}</span>
        {pending && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={check} disabled={busy === 'sync'}>
            <RefreshCw size={14} className={busy === 'sync' ? 'spin' : ''} /> {t('Check status')}
          </button>
        )}
      </div>
      <ul className="party-list">
        {links.map((l) => {
          const [label, tone] = LINK_STATUS[l.status] || [l.status, 'info'];
          return (
            <li key={l._id}>
              <div>
                <strong>{formatINR(l.amount)}</strong>
                <span className="text-xs muted">
                  {[l.billNumber, formatDateTime(l.createdAt), l.source === 'CUSTOMER' ? t('Started by customer') : l.createdBy, l.status === 'PENDING' && l.expiresAt ? t('Valid till {date}', { date: formatDate(l.expiresAt) }) : '']
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              <div className="party-list-end">
                <span className={`badge badge-${tone}`}>{t(label)}</span>
                {l.status === 'PENDING' && (
                  <>
                    <a
                      className="btn btn-ghost btn-icon btn-sm"
                      href={payLinkWhatsapp({ phone, name, amount: l.amount, url: l.shortUrl, billNumber: l.billNumber }, storeName)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('Send on WhatsApp')}
                      title={t('Send on WhatsApp')}
                      onClick={() => logShare({ ...(l.bill ? { bill: l.bill } : { party: l.party }), channel: 'PAY_LINK', amount: l.amount })}
                    >
                      <WhatsAppIcon size={16} />
                    </a>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={t('Cancel link')} title={t('Cancel link')} disabled={busy === l._id} onClick={() => cancel(l)}>
                      <XCircle size={16} />
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/* ─── Receipt buttons for one payment ───────────────────── */

export const ReceiptButtons = ({ payment, party, storeName, toast }) => {
  const { t } = useT();
  if (!payment.receiptToken) return null;
  const wa = party?.phone ? receiptWhatsapp(payment, party, storeName) : '';
  return (
    <span className="receipt-buttons">
      <a className="btn btn-ghost btn-icon btn-sm" href={receiptLink(payment)} target="_blank" rel="noopener noreferrer" aria-label={t('View receipt')} title={t('View receipt')}>
        <Receipt size={16} />
      </a>
      {wa && (
        <a className="btn btn-ghost btn-icon btn-sm" href={wa} target="_blank" rel="noopener noreferrer" aria-label={t('Send receipt on WhatsApp')} title={t('Send receipt on WhatsApp')} onClick={() => logShare({ payment: payment._id, channel: 'RECEIPT' })}>
          <WhatsAppIcon size={16} />
        </a>
      )}
      <button
        type="button"
        className="btn btn-ghost btn-icon btn-sm"
        aria-label={t('Receipt PDF')}
        title={t('Receipt PDF')}
        onClick={async () => {
          try {
            await downloadReceiptPdf(payment);
          } catch (err) {
            toast?.(errorMessage(err, 'Could not download the PDF.'), 'error');
          }
        }}
      >
        <Download size={16} />
      </button>
    </span>
  );
};
