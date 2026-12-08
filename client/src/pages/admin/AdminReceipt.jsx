import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Printer, ChevronLeft } from 'lucide-react';
import { adminGetEnquiry } from '../../services/enquiryService';
import { useStoreSettings } from '../../hooks/useStoreSettings';
import { errorMessage, formatDate, formatDateTime, formatINR } from '../../utils/format';
import { t } from '../../i18n';
import { BRAND, brandOf } from '../../config/brand';

const METHOD = { RAZORPAY_LINK: 'Online (Razorpay)', UPI: 'UPI', CASH: 'Cash', BANK: 'Bank transfer', OTHER: 'Card / other' };
const PURPOSE = { ADVANCE: 'Advance', BALANCE: 'Balance', FULL: 'Full payment', OTHER: 'Payment' };

/** Printable payment receipt for an order (shop counter or on request). */
const AdminReceipt = () => {
  const { enquiryNumber } = useParams();
  const s = useStoreSettings();
  const [e, setE] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = `Receipt ${enquiryNumber} | ${BRAND}`;
    adminGetEnquiry(enquiryNumber)
      .then((res) => setE(res.data))
      .catch((err) => setError(errorMessage(err, 'Could not load this order.')));
  }, [enquiryNumber]);

  if (error) return <p className="receipt-page">{error}</p>;
  if (!e) return <p className="receipt-page">{t("Loading…")}</p>;

  const paid = (e.payments || []).filter((p) => p.status === 'PAID');
  const balance = e.quotedAmount != null ? Math.max(0, e.quotedAmount - (e.amountPaid || 0)) : null;

  return (
    <div className="receipt-page">
      <div className="receipt-toolbar no-print">
        <Link to={`/admin/enquiries/${e.enquiryNumber}`} className="btn btn-sm btn-ghost">
          <ChevronLeft size={16} /> {t("Back to order")}
        </Link>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
          <Printer size={16} /> {t("Print receipt")}
        </button>
      </div>

      <article className="receipt">
        <header className="receipt-head">
          <div>
            <h1>{brandOf(s.storeName)}</h1>
            <p>{s.legalBusinessName && s.legalBusinessName !== s.storeName ? s.legalBusinessName : 'Personalised prints & gifts'}</p>
            {s.businessAddress && <p>{s.businessAddress}</p>}
            <p>{[s.supportPhone, s.supportEmail].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="receipt-meta">
            <strong>{t("Payment receipt")}</strong>
            <span>Order {e.enquiryNumber}</span>
            <span>{formatDate(new Date())}</span>
          </div>
        </header>

        <section className="receipt-party">
          <div>
            <span className="receipt-label">{t("Customer")}</span>
            <strong>{e.name}</strong>
            <span>+91 {e.phone}</span>
            {e.email && <span>{e.email}</span>}
          </div>
          {e.requiredBy && (
            <div>
              <span className="receipt-label">{t("Ready by")}</span>
              <strong>{formatDate(e.requiredBy)}</strong>
            </div>
          )}
        </section>

        <table className="receipt-table">
          <thead>
            <tr>
              <th>{t("Item")}</th>
              <th className="num">{t("Qty")}</th>
            </tr>
          </thead>
          <tbody>
            {(e.items || []).map((i) => (
              <tr key={String(i.product)}>
                <td>
                  {i.name}
                  {i.customization && <div className="receipt-sub">“{i.customization}”</div>}
                </td>
                <td className="num">{i.quantity}</td>
              </tr>
            ))}
            {e.message && (
              <tr>
                <td colSpan={2}>
                  {e.items?.length ? <span className="receipt-sub">Notes: {e.message}</span> : e.message}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <dl className="receipt-totals">
          <div>
            <dt>{t("Order total")}</dt>
            <dd>{e.quotedAmount != null ? formatINR(e.quotedAmount) : '—'}</dd>
          </div>
          {paid.map((p) => (
            <div key={p._id}>
              <dt>
                {t(PURPOSE[p.purpose])} · {t(METHOD[p.method])} · {formatDateTime(p.paidAt)}
                {p.reference && ` · Ref ${p.reference}`}
              </dt>
              <dd>− {formatINR(p.amount)}</dd>
            </div>
          ))}
          <div className="receipt-balance">
            <dt>{balance ? 'Balance due' : 'Paid in full'}</dt>
            <dd>{balance != null ? formatINR(balance) : formatINR(e.amountPaid || 0)}</dd>
          </div>
        </dl>

        <footer className="receipt-foot">
          <p>{t('Thank you for choosing {store}! Keep this receipt and your order number for any queries.', { store: brandOf(s.storeName) })}</p>
          <p>{t("Personalised items are made to your approved design and cannot be returned unless damaged or incorrect.")}</p>
        </footer>
      </article>
    </div>
  );
};

export default AdminReceipt;
