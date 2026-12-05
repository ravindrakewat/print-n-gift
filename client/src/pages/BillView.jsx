import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, Printer, IndianRupee } from 'lucide-react';
import BillDocument from '../components/billing/BillDocument';
import StatementTable from '../components/billing/StatementTable';
import { getPublicBill, getPublicStatement, publicBillPdfUrl, publicBillQrUrl, publicStatementQrUrl } from '../services/billingService';
import { errorMessage, formatINR } from '../utils/format';
import { fyOf, todayKey, billTitle } from '../utils/billing';
import { LanguageToggle, useT } from '../i18n';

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

/** Public page for a bill shared on WhatsApp: view, pay by UPI, print or download PDF. */
export const BillView = () => {
  const { token } = useParams();
  const { t } = useT();
  const [bill, setBill] = useState(null);
  const [error, setError] = useState('');
  useNoIndex(bill ? `${billTitle(bill)} ${bill.billNumber} · ${bill.seller?.name || ''}` : 'Bill');

  useEffect(() => {
    getPublicBill(token)
      .then((r) => setBill(r.data))
      .catch((err) => setError(errorMessage(err, 'This bill link is not valid.')));
  }, [token]);

  if (!bill) return <Status error={error} loading />;
  const payLink = bill.status === 'ISSUED' ? upiPayLink(bill.pay, bill.balance, bill.seller?.name || bill.storeName, bill.billNumber) : '';

  return (
    <Shell
      storeName={bill.seller?.name || bill.storeName}
      actions={
        <>
          {payLink && isPhone() && (
            <a className="btn btn-sm btn-primary" href={payLink}>
              <IndianRupee size={15} /> {t('Pay {amount}', { amount: formatINR(bill.balance) })}
            </a>
          )}
          <a className="btn btn-sm" href={publicBillPdfUrl(token)}>
            <Download size={15} /> PDF
          </a>
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            <Printer size={15} /> {t('Print')}
          </button>
        </>
      }
    >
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
  useNoIndex(st ? `Statement · ${st.party.firmName || st.party.name}` : 'Statement');

  useEffect(() => {
    getPublicStatement(token, range)
      .then((r) => setSt(r.data))
      .catch((err) => setError(errorMessage(err, 'This statement link is not valid.')));
  }, [token, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!st) return <Status error={error} loading />;
  const s = st.seller || {};
  const p = st.party;
  const due = st.currentBalance;
  const payLink = upiPayLink(st.pay, due, s.name, `Payment from ${p.firmName || p.name}`.slice(0, 60));
  const last = fyOf(`${Number(fy.from.slice(0, 4)) - 1}-06-01`);

  return (
    <Shell
      storeName={s.name || st.storeName}
      actions={
        <>
          {payLink && isPhone() && (
            <a className="btn btn-sm btn-primary" href={payLink}>
              <IndianRupee size={15} /> {t('Pay {amount}', { amount: formatINR(due) })}
            </a>
          )}
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            <Printer size={15} /> {t('Print')}
          </button>
        </>
      }
    >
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

export default BillView;
