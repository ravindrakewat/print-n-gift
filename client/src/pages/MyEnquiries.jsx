import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ClipboardList, MessageCircle, Plus, ChevronRight, Check, CreditCard } from 'lucide-react';
import { getMyEnquiries, getMyEnquiry } from '../services/enquiryService';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { EmptyState, ErrorState, Pagination, Skeleton, StatusBadge } from '../components/ui';
import { errorMessage, formatDate, formatDateTime, formatINR } from '../utils/format';
import { ENQUIRY_STEPS, whatsappLink, CONTACT_LABEL, enquiryItemImage } from '../utils/enquiry';
import { t } from '../i18n';

/* ─── List ─────────────────────────────────────────────── */
export const MyEnquiriesList = () => {
  usePageTitle('My enquiries');
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ rows: null, pagination: null, error: '' });

  const load = () => {
    setState((s) => ({ ...s, error: '' }));
    getMyEnquiries({ page, limit: 10 })
      .then((res) => setState({ rows: res.data || [], pagination: res.pagination, error: '' }))
      .catch((err) => setState({ rows: [], pagination: null, error: errorMessage(err, 'Could not load your enquiries.') }));
  };
  useEffect(load, [page]);

  return (
    <div className="container container-narrow page">
      <Breadcrumbs items={[{ label: 'My enquiries' }]} />
      <header className="order-head">
        <div>
          <h1 className="h1">{t("My enquiries")}</h1>
          <p className="muted">{t("Track your custom order requests, quotes and design updates.")}</p>
        </div>
        <Link to="/enquiry" className="btn btn-primary btn-sm">
          <Plus size={16} /> {t("New enquiry")}
        </Link>
      </header>

      {state.error ? (
        <ErrorState message={state.error} onRetry={load} />
      ) : state.rows === null ? (
        <div className="stack">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={96} radius="var(--radius-lg)" />
          ))}
        </div>
      ) : state.rows.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={t("No enquiries yet")}
          message="Found something you’d like personalised? Send us an enquiry and we’ll share a design and quote."
          action={
            <Link to="/shop" className="btn btn-primary">
              {t("Browse products")}
            </Link>
          }
        />
      ) : (
        <>
          <ul className="order-list">
            {state.rows.map((e) => (
              <li key={e._id}>
                <Link to={`/enquiries/${e.enquiryNumber}`} className="order-card">
                  <div className="order-card-head">
                    <div>
                      <p className="order-card-number">{e.enquiryNumber}</p>
                      <p className="text-xs muted">Sent {formatDateTime(e.createdAt)}</p>
                    </div>
                    <StatusBadge status={e.status} kind="enquiry" />
                  </div>
                  <div className="order-card-body" style={{ justifyContent: 'space-between' }}>
                    <p className="text-sm truncate" style={{ minWidth: 0 }}>
                      {e.items?.length ? e.items.map((i) => `${i.name} × ${i.quantity}`).join(', ') : e.message || 'Custom enquiry'}
                    </p>
                    <span className="row" style={{ gap: 6, flex: 'none' }}>
                      {e.quotedAmount != null && <strong>{formatINR(e.quotedAmount)}</strong>}
                      <ChevronRight size={18} aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={state.pagination?.page || 1} pages={state.pagination?.pages || 1} onChange={setPage} />
        </>
      )}
    </div>
  );
};

/* ─── Detail ───────────────────────────────────────────── */
const Progress = ({ status }) => {
  if (status === 'CANCELLED') return null;
  const current = ENQUIRY_STEPS.findIndex(([s]) => s === status);
  return (
    <ol className="enq-progress" aria-label={t("Progress")}>
      {ENQUIRY_STEPS.map(([key, label], i) => (
        <li key={key} className={i < current ? 'is-done' : i === current ? 'is-current' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="enq-progress-dot" aria-hidden="true">
            {i < current ? <Check size={12} /> : null}
          </span>
          <span className="enq-progress-label">{t(label)}</span>
        </li>
      ))}
    </ol>
  );
};

export const MyEnquiryDetail = () => {
  const { enquiryNumber } = useParams();
  usePageTitle(`Enquiry ${enquiryNumber}`);
  const settings = useStoreSettings();
  const [enquiry, setEnquiry] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    getMyEnquiry(enquiryNumber)
      .then((res) => setEnquiry(res.data))
      .catch((err) => setError(errorMessage(err, 'Could not load this enquiry.')));
  };
  useEffect(load, [enquiryNumber]);

  const wa = whatsappLink(settings.whatsappNumber, `Hi Print-N-Gift! About my enquiry ${enquiryNumber}: `);

  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'My enquiries', link: '/enquiries' }, { label: enquiryNumber }]} />
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !enquiry ? (
        <div className="stack">
          <Skeleton height={40} width="50%" />
          <Skeleton height={80} />
          <Skeleton height={220} />
        </div>
      ) : (
        <>
          <header className="order-head">
            <div>
              <p className="eyebrow">{t("Enquiry")}</p>
              <h1 className="h1">{enquiry.enquiryNumber}</h1>
              <p className="muted text-sm">Sent {formatDateTime(enquiry.createdAt)}</p>
            </div>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <StatusBadge status={enquiry.status} kind="enquiry" />
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-whatsapp">
                  <MessageCircle size={15} /> {t("Chat about this")}
                </a>
              )}
            </div>
          </header>

          <div className="card card-body" style={{ marginBottom: 'var(--space-5)' }}>
            <Progress status={enquiry.status} />
            {enquiry.status === 'CANCELLED' && <p className="alert alert-warning">{t("This enquiry has been closed. Contact us if you would like to reopen it.")}</p>}
            {enquiry.quotedAmount != null && (
              <p className="enq-quote">
                Quoted price <strong>{formatINR(enquiry.quotedAmount)}</strong>
              </p>
            )}
            {(enquiry.amountPaid > 0 || enquiry.payments?.some((p) => p.payUrl)) && (
              <div className="enq-pay">
                <dl className="pay-summary">
                  <div>
                    <dt>{t("Paid")}</dt>
                    <dd className="is-paid">{formatINR(enquiry.amountPaid)}</dd>
                  </div>
                  {enquiry.balanceDue != null && (
                    <div>
                      <dt>{t("Balance")}</dt>
                      <dd className={enquiry.balanceDue ? 'is-due' : ''}>{formatINR(enquiry.balanceDue)}</dd>
                    </div>
                  )}
                </dl>
                {enquiry.payments
                  .filter((p) => p.payUrl)
                  .map((p) => (
                    <a key={p._id} href={p.payUrl} className="btn btn-gold btn-lg btn-block" rel="noopener noreferrer">
                      <CreditCard size={18} /> Pay {formatINR(p.amount)} securely
                    </a>
                  ))}
                {enquiry.payments.some((p) => p.payUrl) && <p className="text-xs muted" style={{ textAlign: 'center' }}>{t("UPI, cards and net banking via Razorpay")}</p>}
              </div>
            )}
          </div>

          <div className="order-grid">
            <div className="stack">
              {enquiry.items?.length > 0 && (
                <section className="card" aria-labelledby="enq-items-h">
                  <div className="card-header">
                    <h2 id="enq-items-h" className="card-title">{t("Products")}</h2>
                  </div>
                  <ul className="order-items">
                    {enquiry.items.map((i) => (
                      <li key={i.product}>
                        <img src={enquiryItemImage(i)} alt="" width="64" height="64" onError={(e) => (e.currentTarget.src = '/images/placeholder.svg')} />
                        <div>
                          <p className="order-item-name">
                            {i.slug ? <Link to={`/product/${i.slug}`}>{i.name}</Link> : i.name}
                          </p>
                          {i.customization && <p className="text-sm muted">“{i.customization}”</p>}
                        </div>
                        <span className="muted">× {i.quantity}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="card card-body stack" aria-labelledby="enq-upd-h">
                <h2 id="enq-upd-h" className="card-title">{t("Updates")}</h2>
                <ol className="enq-feed">
                  {[...(enquiry.timeline || [])].reverse().map((ev, i) => (
                    <li key={i}>
                      <span className="enq-feed-dot" aria-hidden="true" />
                      <div>
                        <p className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                          <StatusBadge status={ev.status} kind="enquiry" />
                          <span className="text-xs muted">{formatDateTime(ev.at)}</span>
                        </p>
                        {ev.note && <p className="text-sm">{t(ev.note)}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <aside className="card card-body stack text-sm">
              <h2 className="card-title">{t("Your details")}</h2>
              <p>
                <strong>{enquiry.name}</strong>
                <br />
                {enquiry.phone}
                {enquiry.email && (
                  <>
                    <br />
                    {enquiry.email}
                  </>
                )}
              </p>
              <p>Contact by: {t(CONTACT_LABEL[enquiry.preferredContact])}</p>
              {(enquiry.city || enquiry.pincode) && <p>Location: {[enquiry.city, enquiry.pincode].filter(Boolean).join(' – ')}</p>}
              {enquiry.requiredBy && <p>Needed by: {formatDate(enquiry.requiredBy)}</p>}
              {enquiry.budget && <p>Budget: {enquiry.budget}</p>}
              {enquiry.message && (
                <div>
                  <p className="success-label">{t("Your message")}</p>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{enquiry.message}</p>
                </div>
              )}
              {enquiry.attachments?.length > 0 && (
                <div>
                  <p className="success-label">{t("Your images")}</p>
                  <ul className="thumb-grid">
                    {enquiry.attachments.map((a) => (
                      <li key={a._id}>
                        <img src={a.data} alt={a.name || 'Reference image'} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
};
