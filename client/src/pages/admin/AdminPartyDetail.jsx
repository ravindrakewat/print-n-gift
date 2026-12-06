import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Plus, IndianRupee, Pencil, Printer, Link2, Trash2, Download, Globe } from 'lucide-react';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import { ConfirmDialog, ErrorState, Field, Skeleton } from '../../components/ui';
import { PartyModal, PaymentModal } from '../../components/billing/BillingModals';
import StatementTable from '../../components/billing/StatementTable';
import { ActivityList, PayLinkModal, PayLinksList, ReceiptButtons } from '../../components/billing/BillingExtras';
import { BillStatus } from './AdminBills';
import { Balance } from './AdminParties';
import { useAuth } from '../../context/AuthContext';
import { can } from '../../utils/permissions';
import { getParty, partyStatement, voidBillPayment, downloadStatementPdf, logShare } from '../../services/billingService';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { fyOf, todayKey, reminderWhatsapp, statementWhatsapp, statementLink, copyText, paidViaText } from '../../utils/billing';
import { useT, t as translateNow } from '../../i18n';

export const statementRanges = () => {
  const today = todayKey();
  const fy = fyOf(today);
  const last = fyOf(`${Number(fy.from.slice(0, 4)) - 1}-06-01`);
  const [y, m] = today.split('-');
  return [
    ['fy', translateNow('This financial year ({label})', { label: fy.label }), fy.from, fy.to],
    ['last-fy', translateNow('Last financial year ({label})', { label: last.label }), last.from, last.to],
    ['month', 'This month', `${y}-${m}-01`, today],
    ['all', 'All time', '2000-01-01', today],
  ];
};

const AdminPartyDetail = () => {
  const { id } = useParams();
  const { t } = useT();
  const { user } = useAuth();
  const manage = can(user, 'billing.manage');
  const [toast, toastNode] = useToast();
  const [party, setParty] = useState(null);
  const [error, setError] = useState('');
  const ranges = statementRanges();
  const [range, setRange] = useState({ from: ranges[0][2], to: ranges[0][3] });
  const [st, setSt] = useState(null);
  const [stError, setStError] = useState('');
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [voiding, setVoiding] = useState(null);
  const [voidReason, setVoidReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setError('');
    try {
      setParty((await getParty(id)).data);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(errorMessage(err, 'Could not load this customer.'));
    }
  };
  const loadStatement = async () => {
    setStError('');
    try {
      setSt((await partyStatement(id, range)).data);
    } catch (err) {
      setStError(errorMessage(err, 'Could not load the statement.'));
    }
  };
  useEffect(() => {
    load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    loadStatement();
  }, [id, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!party) return <Skeleton height={500} radius="var(--radius-md)" />;

  const refresh = async () => {
    await Promise.all([load(), loadStatement()]);
  };
  const doVoid = async () => {
    setBusy(true);
    try {
      await voidBillPayment(voiding._id, voidReason);
      setVoiding(null);
      setVoidReason('');
      toast('Payment removed');
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  const shared = (channel) => logShare({ party: party._id, channel }).then(() => setVersion((v) => v + 1));
  const statementPdf = async () => {
    try {
      await downloadStatementPdf(party, range);
      shared('PDF');
    } catch (err) {
      toast(errorMessage(err, 'Could not download the PDF.'), 'error');
    }
  };
  const currentRange = ranges.find(([, , f, to]) => f === range.from && to === range.to)?.[0] || 'custom';
  const title = party.firmName || party.name;

  return (
    <>
      <div className="no-print">
        <PageHeader
          title={title}
          description={[party.firmName && party.name, party.phone, party.gstin && `GSTIN ${party.gstin}`, party.address].filter(Boolean).join(' · ')}
          back={{ to: '/admin/parties', label: 'Customer accounts' }}
          actions={
            <>
              <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
                <Pencil size={15} /> {t('Edit')}
              </button>
              <Link to={`/admin/bills/new?party=${party._id}`} className="btn btn-sm btn-primary">
                <Plus size={15} /> {t('New bill')}
              </Link>
            </>
          }
        />

        <div className="party-hero">
          <div className="party-balance">
            <span className="text-sm muted">{party.balance > 0.5 ? t('Balance due') : party.balance < -0.5 ? t('Advance with us') : t('Balance')}</span>
            <Balance value={party.balance} />
            <span className="text-xs muted">
              {t('Billed {billed} · Received {paid}', { billed: formatINR(party.billed), paid: formatINR(party.paid) })}
              {party.openingBalance ? ` · ${t('Opening {amount}', { amount: formatINR(party.openingBalance) })}` : ''}
            </span>
          </div>
          <div className="bill-actions">
            <button type="button" className="btn btn-primary" onClick={() => setPaying(true)}>
              <IndianRupee size={17} /> {t('Record payment')}
            </button>
            <button type="button" className="btn" onClick={() => setLinkOpen(true)}>
              <Globe size={17} /> {t('Online payment link')}
            </button>
            {party.phone && party.balance > 0.5 && (
              <a className="btn btn-whatsapp" href={reminderWhatsapp(party)} target="_blank" rel="noopener noreferrer" onClick={() => shared('REMINDER')}>
                <WhatsAppIcon size={17} /> {t('Payment reminder')}
              </a>
            )}
            {party.phone && (
              <a className="btn" href={statementWhatsapp(party)} target="_blank" rel="noopener noreferrer" onClick={() => shared('STATEMENT')}>
                <WhatsAppIcon size={17} /> {t('Send statement')}
              </a>
            )}
            <button type="button" className="btn" onClick={async () => {
                toast((await copyText(statementLink(party))) ? 'Link copied' : statementLink(party));
                shared('LINK');
              }}
            >
              <Link2 size={17} /> {t('Statement link')}
            </button>
          </div>
        </div>
      </div>

      <div className="print-only statement-print-head">
        <h1>{title}</h1>
        <p>{[party.firmName && party.name, party.phone, party.gstin && `GSTIN ${party.gstin}`].filter(Boolean).join(" · ")}</p>
      </div>
      <Panel
        title="Account statement"
        actions={
          <span className="no-print" style={{ display: 'inline-flex', gap: 'var(--space-2)' }}>
            <button type="button" className="btn btn-sm" onClick={statementPdf}>
              <Download size={15} /> PDF
            </button>
            <button type="button" className="btn btn-sm" onClick={() => window.print()}>
              <Printer size={15} /> {t('Print')}
            </button>
          </span>
        }
      >
        <div className="statement-filters no-print">
          <select
            className="select input-sm"
            aria-label={t('Period')}
            value={currentRange}
            onChange={(e) => {
              const r = ranges.find(([k]) => k === e.target.value);
              if (r) setRange({ from: r[2], to: r[3] });
            }}
          >
            {ranges.map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
            {currentRange === 'custom' && <option value="custom">{t('Custom dates')}</option>}
          </select>
          <input className="input input-sm" type="date" aria-label={t('From')} value={range.from} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} />
          <input className="input input-sm" type="date" aria-label={t('To')} value={range.to} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} />
        </div>
        {stError ? <ErrorState message={stError} onRetry={loadStatement} /> : st ? <StatementTable st={st} billLink={(e) => `/admin/bills/${e.id}`} /> : <Skeleton height={200} />}
      </Panel>

      <div className="admin-grid-2 no-print" style={{ marginTop: 'var(--space-6)' }}>
        <Panel title="Bills" padded={false}>
          {party.bills.length === 0 ? (
            <p className="muted text-sm" style={{ padding: 'var(--space-5)' }}>
              {t('No bills yet.')}
            </p>
          ) : (
            <ul className="party-list">
              {party.bills.map((b) => (
                <li key={b._id}>
                  <div>
                    <Link to={`/admin/bills/${b._id}`} className="cell-title">
                      {b.billNumber}
                    </Link>
                    <span className="text-xs muted">{formatDate(b.billDate)}</span>
                  </div>
                  <div className="party-list-end">
                    <strong>{formatINR(b.grandTotal)}</strong>
                    <BillStatus bill={b} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Payments" padded={false}>
          {party.payments.length === 0 ? (
            <p className="muted text-sm" style={{ padding: 'var(--space-5)' }}>
              {t('No payments yet.')}
            </p>
          ) : (
            <ul className="party-list">
              {party.payments.map((p) => (
                <li key={p._id} className={p.status === 'VOID' ? 'is-void' : ''}>
                  <div>
                    <strong>{formatINR(p.amount)}</strong>
                    <span className="text-xs muted">
                      {formatDate(p.date)} · {t(paidViaText(p))}
                      {p.reference ? ` · ${p.reference}` : ''}
                      {p.receiptNumber ? ` · ${p.receiptNumber}` : ''}
                    </span>
                    <span className="text-xs muted">
                      {p.status === 'VOID'
                        ? t('Removed{reason}', { reason: p.voidReason ? `: ${p.voidReason}` : '' })
                        : [p.allocations?.length ? t('For {bills}', { bills: p.allocations.map((a) => a.billNumber).join(', ') }) : '', p.unallocated > 0 ? t('{amount} advance', { amount: formatINR(p.unallocated) }) : '', p.gateway ? '' : p.note]
                            .filter(Boolean)
                            .join(' · ')}
                    </span>
                  </div>
                  {p.status !== 'VOID' && (
                    <span className="party-list-end">
                      <ReceiptButtons payment={p} party={party} toast={toast} />
                      {manage && (
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={t('Remove payment')} title={t('Remove payment')} onClick={() => setVoiding(p)}>
                          <Trash2 size={16} />
                        </button>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <PayLinksList links={party.payLinks || []} party={party} phone={party.phone} name={party.name} onChange={refresh} toast={toast} />
        </Panel>
      </div>

      <div className="no-print" style={{ marginTop: 'var(--space-6)' }}>
        <Panel title="History">
          <ActivityList party={party._id} version={version} />
        </Panel>
      </div>

      <PartyModal
        open={editing}
        party={party}
        onClose={() => setEditing(false)}
        onSaved={async () => {
          setEditing(false);
          toast('Customer updated');
          await refresh();
        }}
      />
      <PaymentModal
        open={paying}
        party={party}
        onClose={() => setPaying(false)}
        onSaved={async () => {
          setPaying(false);
          toast('Payment recorded');
          await refresh();
        }}
      />
      <PayLinkModal open={linkOpen} party={party} onClose={() => setLinkOpen(false)} onDone={load} />
      <ConfirmDialog
        open={Boolean(voiding)}
        title="Remove this payment?"
        message={voiding ? t('{amount} on {date} will be removed from the account and the bills will show as due again. It stays in the history as removed.', { amount: formatINR(voiding.amount), date: formatDate(voiding.date) }) : ''}
        confirmLabel="Remove payment"
        tone="danger"
        busy={busy}
        onConfirm={doVoid}
        onCancel={() => setVoiding(null)}
      >
        <Field label="Reason (optional)">
          <input className="input" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} maxLength={300} placeholder={t('e.g. Entered twice')} />
        </Field>
      </ConfirmDialog>
      {toastNode}
    </>
  );
};

export default AdminPartyDetail;
