import React from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatINR } from '../../utils/format';
import { useT } from '../../i18n';

const bal = (v) => (v > 0.005 ? `${formatINR(v)} Dr` : v < -0.005 ? `${formatINR(-v)} Cr` : formatINR(0));

/**
 * Ledger: opening balance, bills (debit), payments (credit) and running balance.
 * "Dr" = the customer owes the shop; "Cr" = advance with the shop.
 */
const StatementTable = ({ st, billLink }) => {
  const { t } = useT();
  return (
    <div className="statement">
      <p className="statement-period text-sm">
        {t('From {from} to {to}', { from: formatDate(st.from), to: formatDate(st.to) })}
      </p>
      <div className="table-wrap">
        <table className="table statement-table">
          <thead>
            <tr>
              <th>{t('Date')}</th>
              <th>{t('Details')}</th>
              <th className="num">{t('Bill (Dr)')}</th>
              <th className="num">{t('Paid (Cr)')}</th>
              <th className="num">{t('Balance')}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="statement-opening">
              <td>{formatDate(st.from)}</td>
              <td>{t('Opening balance')}</td>
              <td className="num" />
              <td className="num" />
              <td className="num">{bal(st.opening)}</td>
            </tr>
            {st.entries.map((e) => (
              <tr key={`${e.kind}-${e.id}`}>
                <td>{formatDate(e.date)}</td>
                <td>
                  {e.kind === 'BILL' ? (
                    <>
                      {billLink ? <Link to={billLink(e)}>{e.ref}</Link> : <strong>{e.ref}</strong>}
                      <span className="text-xs muted"> · {t(e.description)}</span>
                    </>
                  ) : (
                    <span>
                      {e.description}
                      {e.ref ? <span className="text-xs muted"> · {e.ref}</span> : null}
                      {e.receiptNumber ? (
                        <span className="text-xs muted">
                          {' · '}
                          {e.receiptToken ? (
                            <a href={`/receipt/${e.receiptToken}`} target="_blank" rel="noopener noreferrer">
                              {t('Receipt {number}', { number: e.receiptNumber })}
                            </a>
                          ) : (
                            t('Receipt {number}', { number: e.receiptNumber })
                          )}
                        </span>
                      ) : null}
                    </span>
                  )}
                </td>
                <td className="num">{e.debit ? formatINR(e.debit) : ''}</td>
                <td className="num text-success">{e.credit ? formatINR(e.credit) : ''}</td>
                <td className="num">{bal(e.balance)}</td>
              </tr>
            ))}
            {st.entries.length === 0 && (
              <tr>
                <td colSpan={5} className="muted text-sm">
                  {t('No bills or payments in this period.')}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={2}>{t('Total for the period')}</th>
              <th className="num">{formatINR(st.totalBilled)}</th>
              <th className="num">{formatINR(st.totalReceived)}</th>
              <th className="num">{bal(st.closing)}</th>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={`statement-closing ${st.closing > 0.005 ? 'is-due' : ''}`}>
        {st.closing > 0.005 ? t('Balance due on {date}: {amount}', { date: formatDate(st.to), amount: formatINR(st.closing) }) : st.closing < -0.005 ? t('Advance on {date}: {amount}', { date: formatDate(st.to), amount: formatINR(-st.closing) }) : t('Nothing due on {date}', { date: formatDate(st.to) })}
      </p>
    </div>
  );
};

export default StatementTable;
