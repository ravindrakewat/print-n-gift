import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Printer, Download, Link2, Pencil, IndianRupee, Ban, CheckCircle2, Plus, Globe } from 'lucide-react';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { ActivityList, PayLinkModal, PayLinksList, ReceiptButtons } from '../../components/billing/BillingExtras';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import { ConfirmDialog, ErrorState, Field, Skeleton } from '../../components/ui';
import BillDocument from '../../components/billing/BillDocument';
import { PaymentModal } from '../../components/billing/BillingModals';
import { BillStatus } from './AdminBills';
import adminService from '../../services/adminService';
import { useAuth } from '../../context/AuthContext';
import { can } from '../../utils/permissions';
import { getBill, cancelBill, downloadBillPdf, publicBillQrUrl, logShare } from '../../services/billingService';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { billWhatsapp, billLink, copyText, paidViaText } from '../../utils/billing';
import { useT } from '../../i18n';
import { BRAND, brandOf } from '../../config/brand';

const AdminBillDetail = () => {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { t } = useT();
  const { user } = useAuth();
  const manage = can(user, 'billing.manage');
  const [toast, toastNode] = useToast();
  const [bill, setBill] = useState(null);
  const [pay, setPay] = useState({});
  const [storeName, setStoreName] = useState(BRAND);
  const [error, setError] = useState('');
  const [payOpen, setPayOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const created = params.get('created') === '1';

  const load = async () => {
    setError('');
    try {
      const [b, s] = await Promise.all([getBill(id), adminService.getAdminSettings().catch(() => ({ data: {} }))]);
      setBill(b.data);
      setVersion((v) => v + 1);
      setPay(s.data?.billing || {});
      setStoreName(brandOf(s.data?.storeName));
    } catch (err) {
      setError(errorMessage(err, 'Could not load this bill.'));
    }
  };
  useEffect(() => {
    load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!bill) return <Skeleton height={600} radius="var(--radius-md)" />;

  const cancelled = bill.status === 'CANCELLED';
  const wa = billWhatsapp(bill, storeName);
  const share = async () => {
    const link = billLink(bill);
    if (navigator.share) {
      try {
        await navigator.share({ title: bill.billNumber, text: `${bill.billNumber} · ${formatINR(bill.grandTotal)}`, url: link });
        return;
      } catch (_) {
        /* closed or not allowed: fall back to copying */
      }
    }
    toast((await copyText(link)) ? 'Link copied' : link);
  };
  const shared = (channel) => logShare({ bill: bill._id, channel }).then(() => setVersion((v) => v + 1));
  const pdf = async () => {
    setBusy(true);
    try {
      await downloadBillPdf(bill);
      shared('PDF');
    } catch (err) {
      toast(errorMessage(err, 'Could not download the PDF.'), 'error');
    } finally {
      setBusy(false);
    }
  };
  const doCancel = async () => {
    setBusy(true);
    try {
      setBill((await cancelBill(bill._id, reason)).data);
      setVersion((v) => v + 1);
      setCancelOpen(false);
      toast('Bill cancelled');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="no-print">
        <PageHeader
          title={bill.billNumber}
          back={{ to: '/admin/bills', label: 'Bills' }}
          actions={
            <>
              <BillStatus bill={bill} />
              {!cancelled && (
                <Link to={`/admin/bills/${bill._id}/edit`} className="btn btn-sm">
                  <Pencil size={15} /> {t('Edit')}
                </Link>
              )}
              <Link to="/admin/bills/new" className="btn btn-sm">
                <Plus size={15} /> {t('New bill')}
              </Link>
            </>
          }
        />

        {created && (
          <div className="bill-note is-success" role="status">
            <CheckCircle2 size={18} aria-hidden="true" />
            <div>
              <strong>{t('Bill {number} saved', { number: bill.billNumber })}</strong>
              <span>{t('Send it to the customer on WhatsApp, or print it.')}</span>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setParams({}, { replace: true })}>
              {t('OK')}
            </button>
          </div>
        )}

        <div className="bill-actions">
          {wa ? (
            <a className="btn btn-whatsapp" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => shared('WHATSAPP')}>
              <WhatsAppIcon size={18} /> {t('Send on WhatsApp')}
            </a>
          ) : (
            <span className="text-xs muted">{t('Add a mobile number to the customer to send on WhatsApp.')}</span>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              share();
              shared('LINK');
            }}
          >
            <Link2 size={17} /> {t('Share link')}
          </button>
          <button type="button" className="btn" onClick={pdf} disabled={busy}>
            <Download size={17} /> PDF
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              window.print();
              shared('PRINT');
            }}
          >
            <Printer size={17} /> {t('Print')}
          </button>
          {!cancelled && bill.balance > 0 && (
            <button type="button" className="btn" onClick={() => setLinkOpen(true)}>
              <Globe size={17} /> {t('Online payment link')}
            </button>
          )}
          {!cancelled && bill.balance > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => setPayOpen(true)}>
              <IndianRupee size={17} /> {t('Record payment')}
            </button>
          )}
          {!cancelled && manage && (
            <button type="button" className="btn btn-ghost bill-danger" onClick={() => setCancelOpen(true)}>
              <Ban size={17} /> {t('Cancel bill')}
            </button>
          )}
        </div>

        <p className="text-sm muted bill-detail-meta">
          {t('Customer account')}: <Link to={`/admin/parties/${bill.party}`}>{bill.partySnapshot?.firmName || bill.partySnapshot?.name}</Link>
          {bill.enquiryNumber && (
            <>
              {' · '}
              {t('Order')}: <Link to={`/admin/enquiries/${bill.enquiryNumber}`}>{bill.enquiryNumber}</Link>
            </>
          )}
          {bill.createdBy && <> · {t('Made by {name}', { name: bill.createdBy })}</>}
        </p>
      </div>

      <div className="bill-sheet">
        <BillDocument bill={bill} pay={pay} qrUrl={publicBillQrUrl(bill.shareToken, `${bill.balance}`)} />
      </div>

      <div className="admin-grid-2 no-print bill-records">
        <Panel title="Payments & receipts" padded={false}>
          {bill.payments.length === 0 ? (
            <p className="muted text-sm" style={{ padding: 'var(--space-5)' }}>
              {t('No payments yet.')}
            </p>
          ) : (
            <ul className="party-list">
              {bill.payments.map((p) => (
                <li key={p._id}>
                  <div>
                    <strong>
                      {formatINR(p.appliedHere)}
                      {p.appliedHere !== p.amount && <span className="text-xs muted"> {t('of {amount}', { amount: formatINR(p.amount) })}</span>}
                    </strong>
                    <span className="text-xs muted">
                      {[formatDate(p.date), t(paidViaText(p)), p.reference].filter(Boolean).join(' · ')}
                    </span>
                    {p.receiptNumber && <span className="text-xs muted">{t('Receipt {number}', { number: p.receiptNumber })}</span>}
                  </div>
                  <ReceiptButtons payment={p} party={{ name: bill.partySnapshot?.name, phone: bill.partySnapshot?.phone }} storeName={storeName} toast={toast} />
                </li>
              ))}
            </ul>
          )}
          <PayLinksList links={bill.payLinks || []} bill={bill} phone={bill.partySnapshot?.phone} name={bill.partySnapshot?.name} storeName={storeName} onChange={load} toast={toast} />
        </Panel>
        <Panel title="History">
          <ActivityList bill={bill._id} version={version} />
        </Panel>
      </div>

      <PaymentModal
        open={payOpen}
        bill={bill}
        onClose={() => setPayOpen(false)}
        onSaved={async () => {
          setPayOpen(false);
          toast('Payment recorded');
          await load();
        }}
      />
      <PayLinkModal open={linkOpen} bill={bill} storeName={storeName} onClose={() => setLinkOpen(false)} onDone={load} />
      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this bill?"
        message="The bill keeps its number and shows as cancelled (bills are never deleted, as GST rules require). Any payment on it moves to the customer's other bills or stays as advance."
        confirmLabel="Cancel bill"
        tone="danger"
        busy={busy}
        onConfirm={doCancel}
        onCancel={() => setCancelOpen(false)}
      >
        <Field label="Reason (optional)">
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder={t('e.g. Wrong rate, made a new bill')} />
        </Field>
      </ConfirmDialog>
      {toastNode}
    </>
  );
};

export default AdminBillDetail;
