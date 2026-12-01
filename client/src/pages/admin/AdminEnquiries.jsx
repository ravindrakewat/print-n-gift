import React from 'react';
import { Link } from 'react-router-dom';
import { Phone, Paperclip, Store } from 'lucide-react';
import { adminListEnquiries } from '../../services/enquiryService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList } from '../../components/admin/AdminUI';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import { StatusBadge } from '../../components/ui';
import { formatDate, formatDateTime, formatINR } from '../../utils/format';
import { ENQUIRY_STATUS, CONTACT_LABEL, customerWhatsappLink } from '../../utils/enquiry';
import { hasSignage, sizeText } from '../../utils/jobs';
import { useT } from '../../i18n';

const TABS = [
  ['OPEN', 'Open'],
  ['NEW', 'New'],
  ['CONTACTED', 'Contacted'],
  ['DESIGNING', 'Designing'],
  ['QUOTED', 'Quoted'],
  ['CONFIRMED', 'Confirmed'],
  ['IN_PRODUCTION', 'In production'],
  ['DISPATCHED', 'Dispatched'],
  ['COMPLETED', 'Completed'],
  ['CANCELLED', 'Closed'],
  ['ALL', 'All'],
];

/** Customers who haven't heard from us yet are the priority. */
const waitingLabel = (e, t) => {
  if (e.status !== 'NEW') return null;
  const hours = Math.floor((Date.now() - new Date(e.createdAt).getTime()) / 36e5);
  if (hours < 1) return t('Just now');
  return hours < 24 ? t('Waiting {n}h', { n: hours }) : t('Waiting {n}d', { n: Math.floor(hours / 24) });
};

const AdminEnquiries = () => {
  const { t } = useT();
  const list = useAdminList(
    (params) => {
      const p = { ...params };
      if (!p.status) p.status = 'OPEN';
      if (p.status === 'ALL') delete p.status;
      if (p.kind !== 'SIGNAGE') delete p.kind;
      return adminListEnquiries(p);
    },
    { filterKeys: ['status', 'sort', 'kind'] }
  );
  const { query, set } = list;
  const active = query.status || 'OPEN';
  const counts = list.statusCounts || {};

  return (
    <>
      <PageHeader
        title="Enquiries"
        description="Custom order requests. Contact the customer, share the design and quote, then move it along."
        actions={
          <Link to="/admin/enquiries/new" className="btn btn-primary btn-sm">
            <Store size={16} /> {t('Walk-in order')}
          </Link>
        }
      />
      <div className="chip-row enquiry-tabs" role="tablist" aria-label={t('Enquiry status')}>
        {TABS.map(([value, label]) => {
          const count = value === 'OPEN' ? undefined : value === 'ALL' ? undefined : counts[value];
          return (
            <button key={value} type="button" role="tab" aria-selected={active === value} className={`chip ${active === value ? 'is-active' : ''}`} onClick={() => set({ status: value === 'OPEN' ? '' : value })}>
              {t(label)}
              {count ? <span className="chip-count">{count}</span> : null}
            </button>
          );
        })}
      </div>
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder="Number, name, phone, email or product" label="Search enquiries" />
        <FilterSelect label="Type" value={query.kind} onChange={(v) => set({ kind: v })} options={[['', 'All work'], ['SIGNAGE', 'Hoarding & signage']]} />
        <FilterSelect label="Sort" value={query.sort} onChange={(v) => set({ sort: v })} options={[['', 'Newest first'], ['oldest', 'Oldest first'], ['updated', 'Recently updated']]} />
      </Toolbar>
      <DataTable
        caption="Enquiries"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: active === 'OPEN' ? 'No open enquiries' : 'No enquiries match', message: active === 'OPEN' ? 'New enquiries from the store will appear here.' : 'Try another status or clear the search.' }}
        columns={[
          {
            key: 'enquiry',
            header: 'Enquiry',
            render: (e) => (
              <div>
                <Link to={`/admin/enquiries/${e.enquiryNumber}`} className="cell-title">
                  {e.enquiryNumber}
                </Link>
                <div className="cell-sub">
                  {formatDateTime(e.createdAt)}
                  {waitingLabel(e, t) && <span className="badge badge-warning" style={{ marginLeft: 6 }}>{waitingLabel(e, t)}</span>}
                  {(e.attribution?.fbclid || /facebook|instagram|meta|fb|ig/i.test(e.attribution?.utmSource || '')) && (
                    <span className="badge badge-info" style={{ marginLeft: 6 }} title={e.attribution?.utmCampaign || 'Meta ad'}>
                      {t('Ad')}
                    </span>
                  )}
                  {e.source === 'QUICK' && <span className="badge badge-gold" style={{ marginLeft: 6 }}>{t('Quick')}</span>}
                  {e.source === 'WALK_IN' && <span className="badge badge-success" style={{ marginLeft: 6 }}>{t('Walk-in')}</span>}
                  {hasSignage(e) && <span className="badge badge-info" style={{ marginLeft: 6 }}>{t('Hoarding')}</span>}
                </div>
              </div>
            ),
          },
          {
            key: 'customer',
            header: 'Customer',
            render: (e) => (
              <div>
                <div>{e.name}</div>
                <div className="cell-sub">
                  {e.phone} · {t('prefers')} {t(CONTACT_LABEL[e.preferredContact])}
                </div>
              </div>
            ),
          },
          {
            key: 'request',
            header: 'Request',
            hideOnMobile: true,
            render: (e) => (
              <div style={{ maxWidth: 320 }}>
                <div className="truncate">
                  {hasSignage(e) ? [e.signage.material, sizeText(e.signage, t)].filter(Boolean).join(' — ') || e.message : e.items?.length ? e.items.map((i) => `${i.name} × ${i.quantity}`).join(', ') : e.message || '—'}
                </div>
                <div className="cell-sub">
                  {e.requiredBy && `${t('Needed by')} ${formatDate(e.requiredBy)} `}
                  {e.attachmentCount > 0 && (
                    <span className="row" style={{ display: 'inline-flex', gap: 3 }}>
                      <Paperclip size={12} aria-hidden="true" /> {e.attachmentCount}
                    </span>
                  )}
                </div>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (e) => (
              <div>
                <StatusBadge status={e.status} kind="enquiry" />
                {e.quotedAmount != null && <div className="cell-sub">{formatINR(e.quotedAmount)}</div>}
              </div>
            ),
          },
          {
            key: 'contact',
            header: 'Contact',
            align: 'right',
            render: (e) => (
              <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                <a className="btn btn-sm btn-icon btn-whatsapp" href={customerWhatsappLink(e.phone, `Hi ${e.name.split(' ')[0]}, this is Print-N-Gift about your enquiry ${e.enquiryNumber}.`)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${e.name}`}>
                  <WhatsAppIcon size={16} />
                </a>
                <a className="btn btn-sm btn-icon" href={`tel:+91${e.phone}`} aria-label={`Call ${e.name}`}>
                  <Phone size={15} />
                </a>
              </span>
            ),
          },
        ]}
      />
      <p className="text-xs muted" style={{ marginTop: 'var(--space-3)' }}>
        {t('Statuses')}: {Object.values(ENQUIRY_STATUS).map(([l]) => t(l)).join(' → ')}
      </p>
    </>
  );
};

export default AdminEnquiries;
