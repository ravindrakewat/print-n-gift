import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, Printer, IndianRupee, CheckCircle2, ShieldCheck, Smartphone } from 'lucide-react';
import BillDocument, { amountInWords } from '../components/billing/BillDocument';
import StatementTable from '../components/billing/StatementTable';
import {
  getPublicBill,
  getPublicStatement,
  getPublicReceipt,
  publicBillPdfUrl,
  publicBillQrUrl,
  publicStatementQrUrl,
  publicStatementPdfUrl,
  publicReceiptPdfUrl,
  payBillOnline,
  payAccountOnline,
  confirmOnlinePayment,
} from '../services/billingService';
import { errorMessage, formatDate, formatINR } from '../utils/format';
import { fyOf, todayKey, billTitle } from '../utils/billing';
import { LanguageToggle, useT } from '../i18n';
import { brandOf } from '../config/brand';

/** Keep shared bills and statements out of search engines. */
const useNoIndex = (title) => {
  useEffect(() => {
    document.title = title;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, [title]);
};

const upiPayLink = (pay, amount, name, note) =>
  pay?.upiId && amount > 0 ? `upi://pay?pa=${encodeURIComponent(pay.upiId)}&pn=${encodeURIComponent(name)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}` : '';
const isPhone = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent);

const RZP_KEYS = ['razorpay_payment_link_id', 'razorpay_payment_link_reference_id', 'razorpay_payment_link_status', 'razorpay_payment_id', 'razorpay_signature'];

/**
 * When the customer comes back from Razorpay the page URL carries a signed result. Confirm
 * it with the server (which records the payment), then clean the URL.
 * Returns { state: 'idle' | 'confirming' | 'checking' | 'paid' | 'failed', receiptToken, receiptNumber, amount }.
 */
const useRazorpayReturn = () => {
  const [result, setResult] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return q.get('razorpay_payment_link_id') ? { state: 'confirming' } : { state: 'idle' };
  });
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.get('razorpay_payment_link_id')) return;
    const params = Object.fromEntries(RZP_KEYS.map((k) => [k, q.get(k) || '']));
    RZP_KEYS.forEach((k) => q.delete(k));
    window.history.replaceState(null, '', `${window.location.pathname}${q.toString() ? `?${q}` : ''}`);
    if (params.razorpay_payment_link_status !== 'paid') {
      setResult({ state: 'failed' });
      return;
    }
    confirmOnlinePayment(params)
      .then((r) => setResult({ state: r.data.status === 'PAID' ? 'paid' : 'checking', ...r.data }))
      .catch(() => setResult({ state: 'checking' }));
  }, []);
  return result;
};

const PaidBanner = ({ result }) => {
  const { t } = useT();
  if (result.state === 'idle') return null;
  if (result.state === 'failed') {
    return (
      <div className="bill-note is-warning no-print" role="status">
        <div>
          <strong>{t('Payment was not completed')}</strong>
          <span>{t('No money was taken. You can try again.')}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="bill-note is-success no-print" role="status">
      <CheckCircle2 size={20} aria-hidden="true" />
      <div>
        <strong>{result.state === 'paid' ? t('Payment received — thank you!') : t('Thank you! We are confirming your payment.')}</strong>
        <span>
          {result.state === 'paid' && result.receiptToken ? (
            <a href={`/receipt/${result.receiptToken}`}>{t('View receipt {number}', { number: result.receiptNumber })}</a>
          ) : (
            t('It will show here in a minute.')
          )}
        </span>
      </div>
    </div>
  );
};

/** "Pay online" box: Razorpay (UPI / card / net banking) and, on phones, a direct UPI app link. */
const PayBox = ({ due, onlinePay, upiLink, onPay, allowAmount = false }) => {
  const { t } = useT();
  const [amount, setAmount] = useState(String(due));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setAmount(String(due)), [due]);
  if (!(due >= 1) || (!onlinePay && !(upiLink && isPhone()))) return null;
  const go = async () => {
    const value = allowAmount ? Number(amount) : due;
    if (!(value >= 1) || value > due + 0.001) return setError(t('Enter an amount between ₹1 and {amount}.', { amount: formatINR(due) }));
    setBusy(true);
    setError('');
    try {
      const res = await onPay(value);
      window.location.href = res.data.url;
    } catch (err) {
      setError(errorMessage(err, 'Could not start the payment. Please try again.'));
      setBusy(false);
    }
  };
  return (
    <section className="pay-box no-print" aria-label={t('Pay online')}>
      <div className="pay-box-amount">
        <span>{t('Amount due')}</span>
        <strong>{formatINR(due)}</strong>
      </div>
      {onlinePay && allowAmount && (
        <label className="pay-box-input">
          <span>{t('Amount to pay (₹)')}</span>
          <input className="input" type="number" inputMode="decimal" min="1" max={due} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
      )}
      <div className="pay-box-actions">
        {onlinePay && (
          <button type="button" className="btn btn-primary btn-lg" onClick={go} disabled={busy}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <IndianRupee size={18} />} {t('Pay online')}
          </button>
        )}
        {upiLink && isPhone() && (
          <a className="btn btn-lg" href={upiLink}>
            <Smartphone size={18} /> {t('Pay with UPI app')}
          </a>
        )}
      </div>
      {onlinePay && (
        <p className="pay-box-note">
          <ShieldCheck size={14} aria-hidden="true" /> {t('UPI, card or net banking · secured by Razorpay · receipt sent automatically')}
        </p>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
};

const Shell = ({ storeName, children, actions }) => (
  <div className="public-bill">
    <header className="public-bill-bar no-print">
      <span className="public-bill-brand">
        <img src="/logo.svg" alt="" width="32" height="32" />
        {storeName}
      </span>
      <div className="public-bill-actions">
        {actions}
        <LanguageToggle compact />
      </div>
    </header>
    <main className="public-bill-main">{children}</main>
  </div>
);

const Status = ({ error, loading }) => (
  <div className="public-bill-main">
    {error ? (
      <div className="card" style={{ padding: 'var(--space-8)', textAlign: 'center' }}>
        <h1 className="h3">{error}</h1>
        <p className="muted">Please ask the shop to send the link again.</p>
      </div>
    ) : loading ? (
      <div className="skeleton" style={{ height: 600, borderRadius: 12 }} />
    ) : null}
  </div>
);

/** Public page for a bill shared on WhatsApp: view, pay online or by UPI, print or download PDF. */
export const BillView = () => {
  const { token } = useParams();
  const { t } = useT();
  const [bill, setBill] = useState(null);
  const [error, setError] = useState('');
  const paid = useRazorpayReturn();
  useNoIndex(bill ? `${billTitle(bill)} ${bill.billNumber} · ${bill.seller?.name || ''}` : 'Bill');

  useEffect(() => {
    if (paid.state === 'confirming') return undefined; // wait until the payment is confirmed
    let alive = true;
    getPublicBill(token, paid.state === 'idle' ? { view: 1 } : {})
      .then((r) => alive && setBill(r.data))
      .catch((err) => alive && setError(errorMessage(err, 'This bill link is not valid.')));
    return () => {
      alive = false;
    };
  }, [token, paid.state]);

  // Still confirming after a return from Razorpay: look again in a few seconds.
  useEffect(() => {
    if (paid.state !== 'checking' || !bill) return undefined;
    const id = setTimeout(() => getPublicBill(token).then((r) => setBill(r.data)).catch(() => {}), 5000);
    return () => clearTimeout(id);
  }, [paid.state, bill, token]);

  if (!bill) return <Status error={error} loading />;
  const upiLink = bill.status === 'ISSUED' ? upiPayLink(bill.pay, bill.balance, brandOf(bill.seller?.name || bill.storeName), bill.billNumber) : '';

  return (
    <Shell
      storeName={brandOf(bill.seller?.name || bill.storeName)}
      actions={
        <>
          <a className="btn btn-sm" href={publicBillPdfUrl(token)}>
            <Download size={15} /> PDF
          </a>
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            <Printer size={15} /> {t('Print')}
          </button>
        </>
      }
    >
      <PaidBanner result={paid} />
      {bill.status === 'ISSUED' && <PayBox due={bill.balance} onlinePay={bill.onlinePay} upiLink={upiLink} onPay={() => payBillOnline(token)} />}
      <div className="bill-sheet">
        <BillDocument bill={bill} pay={bill.pay} qrUrl={publicBillQrUrl(token, `${bill.balance}`)} />
      </div>
    </Shell>
  );
};

/** Public account statement for a customer (khata), shared on WhatsApp. */
export const StatementView = () => {
  const { token } = useParams();
  const { t } = useT();
  const fy = fyOf(todayKey());
  const [range, setRange] = useState({ from: fy.from, to: fy.to });
  const [st, setSt] = useState(null);
  const [error, setError] = useState('');
  const viewedRef = useRef(false);
  const paid = useRazorpayReturn();
  useNoIndex(st ? `Statement · ${st.party.firmName || st.party.name}` : 'Statement');

  useEffect(() => {
    if (paid.state === 'confirming') return undefined;
    let alive = true;
    const track = !viewedRef.current && paid.state === 'idle';
    viewedRef.current = true;
    getPublicStatement(token, { ...range, ...(track ? { view: 1 } : {}) })
      .then((r) => alive && setSt(r.data))
      .catch((err) => alive && setError(errorMessage(err, 'This statement link is not valid.')));
    return () => {
      alive = false;
    };
  }, [token, range.from, range.to, paid.state]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!st) return <Status error={error} loading />;
  const s = st.seller || {};
  const p = st.party;
  const due = st.currentBalance;
  const upiLink = upiPayLink(st.pay, due, s.name, `Payment from ${p.firmName || p.name}`.slice(0, 60));
  const last = fyOf(`${Number(fy.from.slice(0, 4)) - 1}-06-01`);

  return (
    <Shell
      storeName={brandOf(s.name || st.storeName)}
      actions={
        <>
          <a className="btn btn-sm" href={publicStatementPdfUrl(token, range)}>
            <Download size={15} /> PDF
          </a>
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            <Printer size={15} /> {t('Print')}
          </button>
        </>
      }
    >
      <PaidBanner result={paid} />
      <PayBox due={due} onlinePay={st.onlinePay} upiLink={upiLink} allowAmount onPay={(amount) => payAccountOnline(token, amount)} />
      <article className="bill-doc statement-doc">
        <header className="bill-head">
          <div className="bill-seller">
            <h2>{s.name}</h2>
            {s.address && <p>{s.address}</p>}
            {(s.phone || s.email) && <p>{[s.phone && `Ph: ${s.phone}`, s.email].filter(Boolean).join('  ·  ')}</p>}
            {s.gstin && <p className="bill-strong">GSTIN: {s.gstin}</p>}
          </div>
          <div className="bill-meta">
            <strong className="bill-title">{t('Account statement')}</strong>
            <span className="bill-party-name">{p.firmName || p.name}</span>
            {p.firmName && <span>{p.name}</span>}
            {p.phone && <span className="bill-muted">{p.phone}</span>}
            {p.gstin && <span className="bill-muted">GSTIN: {p.gstin}</span>}
          </div>
        </header>

        <div className={`statement-due ${due > 0.5 ? 'is-due' : ''}`}>
          <span>{due > 0.5 ? t('Total due today') : due < -0.5 ? t('Advance with us') : t('Nothing due — thank you!')}</span>
          {Math.abs(due) > 0.5 && <strong>{formatINR(Math.abs(due))}</strong>}
        </div>

        <div className="statement-filters no-print">
          {[
            [fy.from, fy.to, t('This year ({label})', { label: fy.label })],
            [last.from, last.to, t('Last year ({label})', { label: last.label })],
            ['2000-01-01', todayKey(), t('All time')],
          ].map(([from, to, label]) => (
            <button key={from} type="button" className={`bill-chip ${range.from === from && range.to === to ? 'is-on' : ''}`} onClick={() => setRange({ from, to })}>
              {label}
            </button>
          ))}
        </div>

        <StatementTable st={st} />

        {due > 0.5 && (st.pay?.upiId || st.pay?.accountNumber) && (
          <section className="bill-pay">
            {st.pay?.upiId && (
              <figure className="bill-qr">
                <img src={publicStatementQrUrl(token, `${due}`)} alt={`UPI QR code to pay ${formatINR(due)}`} width="132" height="132" />
                <figcaption>{t('Scan to pay {amount} with any UPI app', { amount: formatINR(due) })}</figcaption>
              </figure>
            )}
            <div>
              <span className="bill-label">{t('Payment details')}</span>
              {st.pay.upiId && (
                <span>
                  UPI: <strong>{st.pay.upiId}</strong>
                </span>
              )}
              {st.pay.accountNumber && st.pay.ifsc && (
                <>
                  <span>A/c name: {st.pay.accountName || s.name}</span>
                  <span>
                    A/c no.: <strong>{st.pay.accountNumber}</strong> · IFSC: <strong>{st.pay.ifsc}</strong>
                  </span>
                  {(st.pay.bankName || st.pay.branch) && <span>{[st.pay.bankName, st.pay.branch].filter(Boolean).join(', ')}</span>}
                </>
              )}
            </div>
          </section>
        )}
      </article>
    </Shell>
  );
};

/** Public payment receipt (sent on WhatsApp / email after a payment). */
export const ReceiptView = () => {
  const { token } = useParams();
  const { t } = useT();
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  useNoIndex(r ? `Receipt ${r.receiptNumber} · ${r.seller?.name || ''}` : 'Receipt');

  useEffect(() => {
    getPublicReceipt(token, { view: 1 })
      .then((res) => setR(res.data))
      .catch((err) => setError(errorMessage(err, 'This receipt link is not valid.')));
  }, [token]);

  if (!r) return <Status error={error} loading />;
  const s = r.seller || {};
  const p = r.party || {};
  const voided = r.status === 'VOID';

  return (
    <Shell
      storeName={brandOf(s.name || r.storeName)}
      actions={
        <>
          <a className="btn btn-sm" href={publicReceiptPdfUrl(token)}>
            <Download size={15} /> PDF
          </a>
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            <Printer size={15} /> {t('Print')}
          </button>
        </>
      }
    >
      <article className={`bill-doc receipt-doc ${voided ? 'is-cancelled' : ''}`}>
        <span className={`bill-stamp ${voided ? 'is-cancelled' : 'is-paid'}`} aria-hidden="true">
          {voided ? 'CANCELLED' : 'RECEIVED'}
        </span>
        <header className="bill-head">
          <div className="bill-seller">
            <h2>{s.name}</h2>
            {s.address && <p>{s.address}</p>}
            {(s.phone || s.email) && <p>{[s.phone && `Ph: ${s.phone}`, s.email].filter(Boolean).join('  ·  ')}</p>}
            {s.gstin && <p className="bill-strong">GSTIN: {s.gstin}</p>}
          </div>
          <div className="bill-meta">
            <strong className="bill-title">{t('Payment receipt')}</strong>
            <span>
              {t('Receipt No.')} <strong>{r.receiptNumber}</strong>
            </span>
            <span>
              {t('Date')} <strong>{formatDate(r.date)}</strong>
            </span>
          </div>
        </header>

        <div className="receipt-from">
          <span className="bill-label">{t('Received from')}</span>
          <strong>{p.firmName || p.name}</strong>
          {p.firmName && <span>{p.name}</span>}
          {p.phone && <span className="bill-muted">{p.phone}</span>}
          {p.gstin && <span className="bill-muted">GSTIN: {p.gstin}</span>}
        </div>

        <div className="receipt-amount">
          <div>
            <span className="bill-label">{t('Amount received')}</span>
            <strong>{formatINR(r.amount)}</strong>
          </div>
          <span className="receipt-words">{amountInWords(r.amount)}</span>
        </div>

        <dl className="receipt-facts">
          <dt>{t('Paid by')}</dt>
          <dd>{r.paidVia}</dd>
          {r.reference && r.reference !== r.razorpayPaymentId && (
            <>
              <dt>{t('Reference / UTR')}</dt>
              <dd>{r.reference}</dd>
            </>
          )}
          {r.razorpayPaymentId && (
            <>
              <dt>{t('Razorpay payment ID')}</dt>
              <dd>{r.razorpayPaymentId}</dd>
            </>
          )}
          {r.note && (
            <>
              <dt>{t('Note')}</dt>
              <dd>{r.note}</dd>
            </>
          )}
        </dl>

        {(r.allocations.length > 0 || r.advance > 0) && (
          <div className="table-wrap">
            <table className="table receipt-table">
              <thead>
                <tr>
                  <th>{t('Adjusted against')}</th>
                  <th className="num">{t('Bill total')}</th>
                  <th className="num">{t('This payment')}</th>
                  <th className="num">{t('Bill balance now')}</th>
                </tr>
              </thead>
              <tbody>
                {r.allocations.map((a) => (
                  <tr key={a.billNumber}>
                    <td>{a.billToken ? <a href={`/bill/${a.billToken}`}>{a.billNumber}</a> : a.billNumber}</td>
                    <td className="num" data-label={t('Bill total')}>{a.billTotal != null ? formatINR(a.billTotal) : '—'}</td>
                    <td className="num" data-label={t('This payment')}>{formatINR(a.amount)}</td>
                    <td className="num" data-label={t('Bill balance now')}>{a.billBalance != null ? formatINR(a.billBalance) : '—'}</td>
                  </tr>
                ))}
                {r.advance > 0 && (
                  <tr>
                    <td>{t('Kept as advance')}</td>
                    <td />
                    <td className="num" data-label={t('This payment')}>{formatINR(r.advance)}</td>
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {voided ? (
          <p className="statement-closing is-due">{t('This payment was cancelled{reason}.', { reason: r.voidReason ? `: ${r.voidReason}` : '' })}</p>
        ) : (
          <p className={`statement-closing ${r.accountBalance > 0.5 ? 'is-due' : ''}`}>
            {r.accountBalance > 0.5
              ? t('Total still due on your account: {amount}', { amount: formatINR(r.accountBalance) })
              : r.accountBalance < -0.5
                ? t('Advance with us: {amount}', { amount: formatINR(-r.accountBalance) })
                : t('Nothing due on your account. Thank you!')}
          </p>
        )}
        <p className="text-xs muted">{t('This is a computer-generated receipt.')}</p>
      </article>
    </Shell>
  );
};

export default BillView;
