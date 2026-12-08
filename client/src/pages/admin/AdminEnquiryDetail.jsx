import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Phone, Mail, Download, Lock, Save, User, History, Printer, Receipt } from 'lucide-react';
import { listBills } from '../../services/billingService';
import { adminGetEnquiry, adminUpdateEnquiry } from '../../services/enquiryService';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import EnquiryPayments from '../../components/admin/EnquiryPayments';
import WorkPanel from '../../components/admin/WorkPanel';
import { useT } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { can } from '../../utils/permissions';
import { hasSignage, sizeText } from '../../utils/jobs';
import { ErrorState, Field, Skeleton, StatusBadge } from '../../components/ui';
import { errorMessage, formatDate, formatDateTime, formatINR } from '../../utils/format';
import { ENQUIRY_STATUS, CONTACT_LABEL, customerWhatsappLink, enquiryItemImage } from '../../utils/enquiry';
import { BRAND } from '../../config/brand';

/** The usual next step for each status, offered as a one-click button. */
const NEXT = {
  NEW: ['CONTACTED', 'Mark as contacted'],
  CONTACTED: ['DESIGNING', 'Start design'],
  DESIGNING: ['QUOTED', 'Quote shared'],
  QUOTED: ['CONFIRMED', 'Customer confirmed'],
  CONFIRMED: ['IN_PRODUCTION', 'Start production'],
  IN_PRODUCTION: ['DISPATCHED', 'Mark dispatched'],
  DISPATCHED: ['COMPLETED', 'Mark completed'],
};

const AdminEnquiryDetail = () => {
  const { enquiryNumber } = useParams();
  const { t } = useT();
  const { user } = useAuth();
  const canBill = can(user, 'billing');
  const [e, setE] = useState(null);
  const [error, setError] = useState('');
  const [toast, toastNode] = useToast();
  const [form, setForm] = useState({ status: '', quotedAmount: '', note: '', share: true });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const hydrate = (data) => {
    setE(data);
    setForm({ status: data.status, quotedAmount: data.quotedAmount ?? '', note: '', share: true });
    setNotes(data.internalNotes || '');
  };

  const load = useCallback(async () => {
    setError('');
    try {
      hydrate((await adminGetEnquiry(enquiryNumber)).data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load this enquiry.'));
    }
  }, [enquiryNumber]);

  useEffect(() => {
    load();
  }, [load]);

  // Bills made for this order (billing section).
  const [bills, setBills] = useState([]);
  useEffect(() => {
    if (!canBill) return;
    listBills({ enquiry: enquiryNumber, limit: 10 })
      .then((r) => setBills(r.data || []))
      .catch(() => setBills([]));
  }, [enquiryNumber, canBill]);
  const activeBill = bills.find((b) => b.status === 'ISSUED');

  const update = async (body, message = 'Enquiry updated') => {
    setBusy(true);
    try {
      hydrate((await adminUpdateEnquiry(enquiryNumber, body)).data);
      toast(message);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!e) return <Skeleton height={420} radius="var(--radius-md)" />;

  const first = e.name.split(' ')[0];
  // Staff who only handle jobs get the job card: no quote, payments, notes or billing.
  const full = !e.jobView;
  const quoteText =
    e.quotedAmount != null
      ? `Hi ${first}, here is the quote for your Print-N-Gift enquiry ${e.enquiryNumber}: ${formatINR(e.quotedAmount)}. Please reply to confirm and we'll start production.`
      : `Hi ${first}, this is Print-N-Gift about your enquiry ${e.enquiryNumber}.`;
  const wa = customerWhatsappLink(e.phone, quoteText);
  const next = NEXT[e.status];

  const submit = (ev) => {
    ev.preventDefault();
    const body = {};
    if (form.status !== e.status) body.status = form.status;
    const q = form.quotedAmount === '' ? null : Number(form.quotedAmount);
    if (q !== (e.quotedAmount ?? null)) body.quotedAmount = q;
    if (form.note.trim()) {
      body.note = form.note.trim();
      body.shareWithCustomer = form.share;
    }
    if (!Object.keys(body).length) {
      toast('Nothing has changed yet.', 'error');
      return;
    }
    update(body);
  };

  return (
    <>
      {toastNode}
      <PageHeader
        title={e.enquiryNumber}
        description={t('Received {date}', { date: formatDateTime(e.createdAt) })}
        back={full ? { to: '/admin/enquiries', label: 'Enquiries' } : { to: '/admin/jobs', label: 'Jobs' }}
        actions={
          <>
            <StatusBadge status={e.status} kind="enquiry" />
            <a className="btn btn-sm btn-whatsapp" href={wa} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon size={16} /> WhatsApp
            </a>
            <a className="btn btn-sm" href={`tel:+91${e.phone}`}>
              <Phone size={15} /> {t('Call')}
            </a>
            {!canBill ? null : activeBill ? (
              <Link className="btn btn-sm btn-primary" to={`/admin/bills/${activeBill._id}`}>
                <Receipt size={15} /> {t('Bill {number}', { number: activeBill.billNumber })}
              </Link>
            ) : (
              <Link className="btn btn-sm btn-primary" to={`/admin/bills/new?enquiry=${e.enquiryNumber}`}>
                <Receipt size={15} /> {t('Make bill')}
              </Link>
            )}
            {full && (
              <Link className="btn btn-sm" to={`/admin/receipt/${e.enquiryNumber}`}>
                <Printer size={15} /> {t('Receipt')}
              </Link>
            )}
            {e.email && (
              <a className="btn btn-sm" href={`mailto:${e.email}?subject=${encodeURIComponent(`Your ${BRAND} enquiry ${e.enquiryNumber}`)}`}>
                <Mail size={15} /> Email
              </a>
            )}
          </>
        }
      />

      <div className="admin-grid-2">
        <div>
          <Panel title="Request">
            {e.items?.length > 0 && (
              <ul className="list-plain enquiry-admin-items">
                {e.items.map((i) => (
                  <li key={String(i.product)}>
                    <img src={enquiryItemImage(i)} alt="" width="56" height="56" onError={(ev) => (ev.currentTarget.src = '/images/placeholder.svg')} />
                    <div>
                      <p className="cell-title">
                        {i.slug ? (
                          <Link to={`/product/${i.slug}`} target="_blank" rel="noopener">
                            {i.name}
                          </Link>
                        ) : (
                          i.name
                        )}
                      </p>
                      <p className="cell-sub">
                        {i.sku && `${i.sku} · `}{t('listed {price} each', { price: formatINR(i.listedPrice) })}
                      </p>
                      {i.customization && <p className="text-sm enquiry-custom">“{i.customization}”</p>}
                    </div>
                    <strong className="nowrap">× {i.quantity}</strong>
                  </li>
                ))}
              </ul>
            )}
            {e.message && (
              <div style={{ marginTop: 'var(--space-4)' }}>
                <p className="field-label">{t('Message')}</p>
                <p style={{ whiteSpace: 'pre-wrap' }}>{e.message}</p>
              </div>
            )}
            {hasSignage(e) && (
              <dl className="enquiry-facts">
                {e.signage.material && (
                  <div>
                    <dt>{t('Material')}</dt>
                    <dd>{t(e.signage.material)}</dd>
                  </div>
                )}
                {e.signage.sqft && (
                  <div>
                    <dt>{t('Size')}</dt>
                    <dd>{sizeText(e.signage, t)}</dd>
                  </div>
                )}
                {e.signage.siteAddress && (
                  <div>
                    <dt>{t('Site')}</dt>
                    <dd>{e.signage.siteAddress}</dd>
                  </div>
                )}
              </dl>
            )}
            <dl className="enquiry-facts">
              {e.requiredBy && (
                <div>
                  <dt>{t('Needed by')}</dt>
                  <dd>{formatDate(e.requiredBy)}</dd>
                </div>
              )}
              {e.budget && (
                <div>
                  <dt>{t('Budget')}</dt>
                  <dd>{e.budget}</dd>
                </div>
              )}
              <div>
                <dt>{t('Source')}</dt>
                <dd>{t({ PRODUCT: 'Product page', CART: 'Quote list', GENERAL: 'Custom order form', WALK_IN: 'Walk-in at the shop', QUICK: 'Quick quote (name + mobile)', SIGNAGE: 'Hoarding page' }[e.source] || e.source)}</dd>
              </div>
              {(() => {
                const a = e.attribution || {};
                const from = a.utmSource || (a.fbclid ? 'Facebook / Instagram ad' : a.gclid ? 'Google ad' : a.referrer ? (() => { try { return new URL(a.referrer).host; } catch (_) { return a.referrer; } })() : '');
                return from ? (
                  <div>
                    <dt>{t('Came from')}</dt>
                    <dd>
                      {from}
                      {a.utmCampaign && ` · ${a.utmCampaign}`}
                      {a.utmContent && ` · ${a.utmContent}`}
                    </dd>
                  </div>
                ) : null;
              })()}
              {e.attribution?.landingPage && (
                <div>
                  <dt>{t('First page')}</dt>
                  <dd className="truncate" style={{ maxWidth: 260 }}>{e.attribution.landingPage}</dd>
                </div>
              )}
            </dl>
          </Panel>

          <WorkPanel enquiry={e} onChange={hydrate} toast={toast} />

          {e.attachments?.length > 0 && (
            <Panel title={t('Reference images ({n})', { n: e.attachments.length })}>
              <ul className="thumb-grid thumb-grid-lg">
                {e.attachments.map((a, idx) => (
                  <li key={a._id}>
                    <a href={a.data} target="_blank" rel="noopener noreferrer" title="Open full size">
                      <img src={a.data} alt={a.name || `Reference ${idx + 1}`} />
                    </a>
                    <a className="thumb-download" href={a.data} download={a.name || `${e.enquiryNumber}-${idx + 1}.jpg`} aria-label={`Download ${a.name || `image ${idx + 1}`}`}>
                      <Download size={14} />
                    </a>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Activity">
            <ol className="enq-feed">
              {[...(e.timeline || [])].reverse().map((ev, i) => (
                <li key={i}>
                  <span className={`enq-feed-dot ${ev.visibleToCustomer === false ? 'is-internal' : ''}`} aria-hidden="true" />
                  <div>
                    <p className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <StatusBadge status={ev.status} kind="enquiry" />
                      <span className="text-xs muted">
                        {formatDateTime(ev.at)} · {ev.by === 'CUSTOMER' ? t('Customer') : ev.byName || t('Team')}
                      </span>
                      {ev.visibleToCustomer === false && (
                        <span className="badge" title={t('Not shown to the customer')}>
                          <Lock size={11} /> {t('Internal')}
                        </span>
                      )}
                    </p>
                    {ev.note && <p className="text-sm">{t(ev.note)}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div>
          {full && (
          <Panel title="Update">
            {next && (
              <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => update({ status: next[0] }, t('Moved to “{status}”', { status: t(ENQUIRY_STATUS[next[0]][0]) }))} style={{ marginBottom: 'var(--space-4)' }}>
                {t(next[1])}
              </button>
            )}
            <form className="stack" onSubmit={submit}>
              <Field label="Status">
                <select className="select" value={form.status} onChange={(ev) => setForm((f) => ({ ...f, status: ev.target.value }))}>
                  {Object.entries(ENQUIRY_STATUS).map(([value, [label]]) => (
                    <option key={value} value={value}>
                      {t(label)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Quoted price (₹)" hint="Total agreed price, including delivery. Shown to the customer.">
                <input className="input" type="number" min="0" step="1" inputMode="numeric" value={form.quotedAmount} onChange={(ev) => setForm((f) => ({ ...f, quotedAmount: ev.target.value }))} />
              </Field>
              <Field label="Add a note" hint={form.share ? 'The customer sees this note in their enquiry and gets a notification.' : 'Only your team sees this note.'}>
                <textarea className="textarea" rows={3} maxLength={2000} value={form.note} onChange={(ev) => setForm((f) => ({ ...f, note: ev.target.value }))} placeholder={t('e.g. Mock-up shared on WhatsApp, waiting for approval')} />
              </Field>
              <label className="check">
                <input type="checkbox" checked={form.share} onChange={(ev) => setForm((f) => ({ ...f, share: ev.target.checked }))} /> {t('Share note with the customer')}
              </label>
              <button type="submit" className="btn btn-block" disabled={busy}>
                {busy ? <span className="spinner" aria-hidden="true" /> : <Save size={16} />} {t('Save update')}
              </button>
            </form>
          </Panel>
          )}

          {full && <EnquiryPayments enquiry={e} onChange={hydrate} toast={toast} />}

          <Panel title="Customer">
            <div className="stack text-sm">
              <p className="row" style={{ gap: 8 }}>
                <User size={16} aria-hidden="true" />
                <strong>{e.name}</strong>
              </p>
              <p>
                <a className="link" href={`tel:+91${e.phone}`}>
                  +91 {e.phone}
                </a>
                {e.email && (
                  <>
                    <br />
                    <a className="link" href={`mailto:${e.email}`}>
                      {e.email}
                    </a>
                  </>
                )}
              </p>
              <p>{t('Prefers')}: {t(CONTACT_LABEL[e.preferredContact])}</p>
              {(e.city || e.pincode) && <p>{t('Location')}: {[e.city, e.pincode].filter(Boolean).join(' – ')}</p>}
              {e.user ? (
                <p>
                  {t('Account')}:{' '}
                  <Link className="link" to={`/admin/customers/${e.user._id}`}>
                    {e.user.firstName} {e.user.lastName}
                  </Link>
                </p>
              ) : (
                <p className="muted">{t('Guest (no account)')}</p>
              )}
              {e.previousEnquiries > 0 && (
                <p className="row" style={{ gap: 6 }}>
                  <History size={14} aria-hidden="true" />
                  <Link className="link" to={`/admin/enquiries?status=ALL&search=${e.phone}`}>
                    {t(e.previousEnquiries === 1 ? '{n} other enquiry from this number' : '{n} other enquiries from this number', { n: e.previousEnquiries })}
                  </Link>
                </p>
              )}
            </div>
          </Panel>

          {full && (
          <Panel title="Internal notes">
            <div className="stack">
              <textarea className="textarea" rows={4} maxLength={5000} value={notes} onChange={(ev) => setNotes(ev.target.value)} placeholder={t('Private notes for your team (never shown to the customer)')} aria-label={t('Internal notes')} />
              <button type="button" className="btn btn-sm" disabled={busy || notes === (e.internalNotes || '')} onClick={() => update({ internalNotes: notes }, 'Notes saved')}>
                <Lock size={14} /> {t('Save notes')}
              </button>
            </div>
          </Panel>
          )}
        </div>
      </div>
    </>
  );
};

export default AdminEnquiryDetail;
