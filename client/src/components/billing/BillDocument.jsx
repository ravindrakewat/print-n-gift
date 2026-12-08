import React from 'react';
import { formatDate } from '../../utils/format';
import { billTitle, METHOD_LABEL, money as formatINR } from '../../utils/billing';
import { brandOf } from '../../config/brand';

/** Indian-style amount in words: "Twelve Thousand Five Hundred Rupees Only". */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const words = (n) => {
  if (n === 0) return 'Zero';
  const two = (x) => (x < 20 ? ONES[x] : `${TENS[Math.floor(x / 10)]}${x % 10 ? ` ${ONES[x % 10]}` : ''}`);
  const parts = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${words(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(`${parts.length ? 'and ' : ''}${two(rest)}`);
  return parts.join(' ');
};
export const amountInWords = (amount) => `${words(Math.round(Number(amount) || 0))} Rupees Only`;

const n2 = (v) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/**
 * The bill as the customer sees it (screen and print). Used in the admin panel and on the
 * public bill link.
 */
const BillDocument = ({ bill, pay = {}, qrUrl = '' }) => {
  const s = { ...(bill.seller || {}), name: brandOf(bill.seller?.name) };
  const p = bill.partySnapshot || {};
  const cancelled = bill.status === 'CANCELLED';
  const showQr = qrUrl && pay.upiId && !cancelled && bill.balance > 0;
  const hasBank = pay.accountNumber && pay.ifsc;

  return (
    <article className="bill-doc" aria-label={`${billTitle(bill)} ${bill.billNumber}`}>
      {cancelled ? <span className="bill-stamp is-cancelled">Cancelled</span> : bill.paymentStatus === 'PAID' ? <span className="bill-stamp is-paid">Paid</span> : null}

      <header className="bill-head">
        <div className="bill-seller">
          <h2>{s.name}</h2>
          {s.address && <p>{s.address}</p>}
          {(s.phone || s.email) && <p>{[s.phone && `Ph: ${s.phone}`, s.email].filter(Boolean).join('  ·  ')}</p>}
          {s.gstin && (
            <p className="bill-strong">
              GSTIN: {s.gstin}
              {s.state ? `  ·  ${s.state} (${s.stateCode})` : ''}
            </p>
          )}
        </div>
        <div className="bill-meta">
          <strong className="bill-title">{billTitle(bill)}</strong>
          <dl>
            <div>
              <dt>Bill no.</dt>
              <dd>{bill.billNumber}</dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{formatDate(bill.billDate)}</dd>
            </div>
            {bill.dueDate && (
              <div>
                <dt>Due date</dt>
                <dd>{formatDate(bill.dueDate)}</dd>
              </div>
            )}
            {bill.enquiryNumber && (
              <div>
                <dt>Order ref.</dt>
                <dd>{bill.enquiryNumber}</dd>
              </div>
            )}
          </dl>
        </div>
      </header>

      <section className="bill-parties">
        <div>
          <span className="bill-label">Bill to</span>
          <strong className="bill-party-name">{p.firmName || p.name}</strong>
          {p.firmName && p.name && <span>{p.name}</span>}
          {p.address && <span className="bill-muted">{p.address}</span>}
          {(p.phone || p.email) && <span className="bill-muted">{[p.phone && `Ph: ${p.phone}`, p.email].filter(Boolean).join('  ·  ')}</span>}
          {p.gstin && <span className="bill-strong">GSTIN: {p.gstin}</span>}
        </div>
        {bill.gst && bill.placeOfSupply && (
          <div className="bill-pos">
            <span className="bill-label">Place of supply</span>
            <strong>{bill.placeOfSupply}</strong>
            <span className="bill-muted">{bill.interState ? 'Inter-state (IGST)' : 'Within state (CGST + SGST)'}</span>
            {bill.priceMode === 'INCLUSIVE' && <span className="bill-muted">Rates include GST</span>}
          </div>
        )}
      </section>

      <div className="bill-table-wrap">
        <table className="bill-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Description</th>
              <th className="num">Qty</th>
              <th className="num">Rate</th>
              {bill.gst ? <th className="num">GST</th> : <th className="num">Disc.</th>}
              {bill.gst && <th className="num">Taxable</th>}
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(bill.items || []).map((it, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>
                  <span className="bill-desc">{it.description}</span>
                  {(it.type === 'SQFT' || it.hsn || (bill.gst && it.discount > 0)) && (
                    <span className="bill-sub">
                      {[
                        it.type === 'SQFT' && `${n2(it.width)} × ${n2(it.height)} ft${it.pieces > 1 ? ` × ${it.pieces} pcs` : ''}`,
                        it.hsn && `HSN/SAC ${it.hsn}`,
                        bill.gst && it.discount > 0 && `Disc. ${formatINR(it.discount)}`,
                      ]
                        .filter(Boolean)
                        .join('  ·  ')}
                    </span>
                  )}
                </td>
                <td className="num">
                  {n2(it.quantity)} {it.unit}
                </td>
                <td className="num">{n2(it.rate)}</td>
                {bill.gst ? <td className="num">{n2(it.gstRate)}%</td> : <td className="num">{it.discount ? n2(it.discount) : '–'}</td>}
                {bill.gst && <td className="num">{n2(it.taxableValue)}</td>}
                <td className="num bill-strong">{n2(it.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per line instead of a wide table. */}
      <ul className="bill-items-mobile">
        {(bill.items || []).map((it, i) => (
          <li key={i}>
            <div className="bill-im-top">
              <span className="bill-desc">
                {i + 1}. {it.description}
              </span>
              <strong>{formatINR(it.total)}</strong>
            </div>
            <span className="bill-sub">
              {[
                it.type === 'SQFT' && `${n2(it.width)} × ${n2(it.height)} ft${it.pieces > 1 ? ` × ${it.pieces}` : ''}`,
                `${n2(it.quantity)} ${it.unit} × ${formatINR(it.rate)}`,
                it.discount > 0 && `− ${formatINR(it.discount)}`,
                bill.gst && `GST ${n2(it.gstRate)}%`,
                it.hsn && `HSN ${it.hsn}`,
              ]
                .filter(Boolean)
                .join('  ·  ')}
            </span>
          </li>
        ))}
      </ul>

      <section className="bill-summary">
        <div className="bill-words">
          <span className="bill-label">Amount in words</span>
          <span>{amountInWords(bill.grandTotal)}</span>
          {bill.gst && bill.totalTax > 0 && <span className="bill-muted">Total GST: {formatINR(bill.totalTax)}</span>}
        </div>
        <dl className="bill-totals">
          {bill.gst ? (
            <>
              <div>
                <dt>Taxable value</dt>
                <dd>{formatINR(bill.taxableValue)}</dd>
              </div>
              {bill.interState ? (
                <div>
                  <dt>IGST</dt>
                  <dd>{formatINR(bill.igst)}</dd>
                </div>
              ) : (
                <>
                  <div>
                    <dt>CGST</dt>
                    <dd>{formatINR(bill.cgst)}</dd>
                  </div>
                  <div>
                    <dt>SGST</dt>
                    <dd>{formatINR(bill.sgst)}</dd>
                  </div>
                </>
              )}
            </>
          ) : (
            <div>
              <dt>Subtotal</dt>
              <dd>{formatINR(bill.subtotal)}</dd>
            </div>
          )}
          {bill.roundOff ? (
            <div>
              <dt>Round off</dt>
              <dd>
                {bill.roundOff > 0 ? '+' : '−'}
                {formatINR(Math.abs(bill.roundOff))}
              </dd>
            </div>
          ) : null}
          <div className="bill-grand">
            <dt>Total</dt>
            <dd>{formatINR(bill.grandTotal)}</dd>
          </div>
          {!cancelled && (
            <>
              <div>
                <dt>Paid</dt>
                <dd>{formatINR(bill.amountPaid)}</dd>
              </div>
              <div className={bill.balance > 0 ? 'bill-due' : 'bill-clear'}>
                <dt>{bill.balance > 0 ? 'Balance due' : 'Fully paid'}</dt>
                <dd>{formatINR(bill.balance)}</dd>
              </div>
            </>
          )}
        </dl>
      </section>

      {!cancelled && bill.payments?.length > 0 && (
        <section className="bill-payments">
          <span className="bill-label">Payments received</span>
          <ul>
            {bill.payments.map((pm, i) => (
              <li key={pm._id || i}>
                <span>
                  {formatDate(pm.date)} · {METHOD_LABEL[pm.method] || pm.method}
                  {pm.receiptNumber &&
                    (pm.receiptToken ? (
                      <>
                        {' · '}
                        <a href={`/receipt/${pm.receiptToken}`} target="_blank" rel="noopener noreferrer">
                          {pm.receiptNumber}
                        </a>
                      </>
                    ) : (
                      ` · ${pm.receiptNumber}`
                    ))}
                </span>
                <strong>{formatINR(pm.appliedHere ?? pm.amount)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!cancelled && (showQr || hasBank || pay.upiId) && (
        <section className="bill-pay">
          {showQr && (
            <figure className="bill-qr">
              <img src={qrUrl} alt={`UPI QR code to pay ${formatINR(bill.balance)}`} width="132" height="132" />
              <figcaption>Scan to pay {formatINR(bill.balance)} with any UPI app</figcaption>
            </figure>
          )}
          <div>
            <span className="bill-label">Payment details</span>
            {pay.upiId && (
              <span>
                UPI: <strong>{pay.upiId}</strong>
              </span>
            )}
            {hasBank && (
              <>
                <span>A/c name: {pay.accountName || s.name}</span>
                <span>
                  A/c no.: <strong>{pay.accountNumber}</strong> · IFSC: <strong>{pay.ifsc}</strong>
                </span>
                {(pay.bankName || pay.branch) && <span>{[pay.bankName, pay.branch].filter(Boolean).join(', ')}</span>}
              </>
            )}
          </div>
        </section>
      )}

      <footer className="bill-foot">
        <div>
          {bill.notes && (
            <p>
              <span className="bill-label">Notes</span>
              {bill.notes}
            </p>
          )}
          {bill.terms && (
            <p className="bill-muted">
              <span className="bill-label">Terms</span>
              {bill.terms}
            </p>
          )}
          {cancelled && bill.cancelReason && (
            <p>
              <span className="bill-label">Cancelled</span>
              {bill.cancelReason}
            </p>
          )}
        </div>
        <div className="bill-sign">
          <span>For {s.name}</span>
          <span className="bill-sign-line">Authorised signatory</span>
        </div>
      </footer>
    </article>
  );
};

export default BillDocument;
