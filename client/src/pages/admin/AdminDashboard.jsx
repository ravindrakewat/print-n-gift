import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IndianRupee, Inbox, MessagesSquare, Truck, Printer, Store, Hammer, CreditCard, Package, Settings, Phone, MapPin, Signpost } from 'lucide-react';
import adminService from '../../services/adminService';
import { adminListJobs } from '../../services/enquiryService';
import { PageHeader, StatCard, Panel, DataTable } from '../../components/admin/AdminUI';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import { ErrorState, StatusBadge } from '../../components/ui';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { customerWhatsappLink } from '../../utils/enquiry';
import { hasSignage, jobSummary, todayYmd, ymd } from '../../utils/jobs';
import { t } from '../../i18n';

/** Hours since an enquiry arrived, for the "waiting" badge. */
const waiting = (d) => {
  const h = Math.floor((Date.now() - new Date(d).getTime()) / 36e5);
  return h < 1 ? t('Just now') : h < 24 ? t('Waiting {n}h', { n: h }) : t('Waiting {n}d', { n: Math.floor(h / 24) });
};

/**
 * The day at a glance: money received, enquiries to call back, today's installations and the
 * printing queue — with shortcuts to the things the team does most.
 */
const AdminDashboard = () => {
  const [metrics, setMetrics] = useState(null);
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [res, j] = await Promise.all([adminService.getDashboardMetrics(), adminListJobs().catch(() => ({ data: [] }))]);
      setMetrics(res.data);
      setJobs(j.data || []);
    } catch (err) {
      setError(errorMessage(err, 'Could not load the dashboard.'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const work = useMemo(() => {
    const list = jobs || [];
    const today = todayYmd();
    const open = list.filter((j) => j.work?.installStatus === 'SCHEDULED');
    return {
      today: open.filter((j) => ymd(j.work.installDate) === today),
      overdue: open.filter((j) => ymd(j.work.installDate) && ymd(j.work.installDate) < today),
      toSchedule: list.filter((j) => j.work?.installStatus === 'TO_SCHEDULE'),
      printing: list.filter((j) => (j.work?.stage || 'NOT_STARTED') !== 'READY' && j.status !== 'COMPLETED' && j.work?.installStatus !== 'DONE'),
      visitsToday: list.filter((j) => ymd(j.work?.siteVisitDate) === today),
    };
  }, [jobs]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  const m = metrics || {};
  const c = m.collections || {};
  const loading = !metrics;
  const fresh = m.waitingEnquiries || [];
  const todayList = [...work.overdue, ...work.today, ...work.visitsToday.filter((j) => !work.today.includes(j))];

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Today at a glance: money received, customers to call back and today’s work."
        actions={
          <>
            <Link to="/admin/jobs" className="btn btn-sm">
              <Hammer size={16} /> {t('Jobs')}
            </Link>
            <Link to="/admin/enquiries/new" className="btn btn-primary btn-sm">
              <Store size={16} /> {t('Walk-in order')}
            </Link>
          </>
        }
      />

      <div className="stat-grid stat-grid-5">
        <StatCard label="Collected today" value={formatINR(c.today)} hint={t('This month {amount}', { amount: formatINR(c.month) })} icon={IndianRupee} tone="emerald" loading={loading} to="/admin/payments" />
        <StatCard label="New enquiries" value={m.newEnquiries} hint="Not contacted yet" icon={Inbox} tone={m.newEnquiries ? 'danger' : 'emerald'} loading={loading} to="/admin/enquiries?status=NEW" />
        <StatCard label="Open enquiries" value={m.openEnquiries} hint="In discussion, design or production" icon={MessagesSquare} tone="info" loading={loading} to="/admin/enquiries" />
        <StatCard
          label="Installations today"
          value={jobs ? work.today.length : ''}
          hint={jobs && (work.overdue.length || work.toSchedule.length) ? t('{a} overdue · {b} to schedule', { a: work.overdue.length, b: work.toSchedule.length }) : undefined}
          icon={Truck}
          tone={work.overdue.length ? 'danger' : 'gold'}
          loading={!jobs}
          to="/admin/jobs"
        />
        <StatCard label="In printing queue" value={jobs ? work.printing.length : ''} icon={Printer} tone="info" loading={!jobs} to="/admin/jobs" />
      </div>

      <div className="admin-grid-2">
        <div>
          <Panel
            title="Call these customers"
            actions={<Link to="/admin/enquiries?status=NEW" className="link text-sm">{t('View all')}</Link>}
            padded={false}
          >
            <DataTable
              loading={loading}
              rows={fresh}
              empty={{ title: 'All caught up', message: 'No new enquiries waiting. New ones from the website and ads appear here.' }}
              columns={[
                {
                  key: 'enquiry',
                  header: 'Enquiry',
                  render: (e) => (
                    <div>
                      <Link to={`/admin/enquiries/${e.enquiryNumber}`} className="cell-title">
                        {e.name}
                      </Link>
                      <div className="cell-sub">
                        {e.enquiryNumber} · <span className="badge badge-warning">{waiting(e.createdAt)}</span>
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'items',
                  header: 'Request',
                  hideOnMobile: true,
                  render: (e) => (
                    <span className="truncate" style={{ display: 'block', maxWidth: 240 }}>
                      {hasSignage(e) ? jobSummary(e, t) : e.items?.length ? e.items.map((i) => `${i.name} × ${i.quantity}`).join(', ') : e.message || t('Custom order')}
                    </span>
                  ),
                },
                {
                  key: 'contact',
                  header: 'Contact',
                  align: 'right',
                  render: (e) => (
                    <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      <a className="btn btn-sm btn-icon btn-whatsapp" href={customerWhatsappLink(e.phone, t('Hi {name}, this is Print-N-Gift about your enquiry {number}.', { name: e.name.split(' ')[0], number: e.enquiryNumber }))} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${e.name}`}>
                        <WhatsAppIcon size={16} />
                      </a>
                      <a className="btn btn-sm btn-icon" href={`tel:+91${e.phone}`} aria-label={t('Call {name}', { name: e.name })}>
                        <Phone size={15} />
                      </a>
                    </span>
                  ),
                },
              ]}
            />
          </Panel>

          <Panel title="Today’s site work" actions={<Link to="/admin/jobs" className="link text-sm">{t('Jobs')}</Link>}>
            {!jobs ? (
              <div className="skeleton" style={{ height: 120 }} />
            ) : !todayList.length ? (
              <p className="muted text-sm">{t('No installations or site visits today.')}</p>
            ) : (
              <ul className="list-plain list-rows">
                {todayList.map((j) => {
                  const overdue = work.overdue.includes(j);
                  const visit = ymd(j.work?.siteVisitDate) === todayYmd() && !work.today.includes(j) && !overdue;
                  return (
                    <li key={j.enquiryNumber}>
                      <span className="cell-main">
                        <span>
                          <Link to={`/admin/enquiries/${j.enquiryNumber}`} className="cell-title">
                            {j.name}
                          </Link>
                          <span className="cell-sub" style={{ display: 'block' }}>
                            {jobSummary(j, t) || j.enquiryNumber}
                          </span>
                          {j.signage?.siteAddress && (
                            <span className="cell-sub row" style={{ gap: 4 }}>
                              <MapPin size={12} aria-hidden="true" /> {j.signage.siteAddress}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <span className={`badge ${overdue ? 'badge-danger' : visit ? 'badge-info' : 'badge-success'}`}>{overdue ? `${t('Overdue')} · ${formatDate(j.work.installDate)}` : visit ? t('Site visit') : t('Installation')}</span>
                        {j.work?.teamName && <span className="text-xs muted">{j.work.teamName}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel title="Latest enquiries" actions={<Link to="/admin/enquiries?status=ALL" className="link text-sm">{t('View all')}</Link>} padded={false}>
            <DataTable
              loading={loading}
              rows={m.recentEnquiries || []}
              empty={{ title: 'No enquiries yet', message: 'Enquiries from the store will show up here.' }}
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
                        {e.name} · {formatDate(e.createdAt)}
                      </div>
                    </div>
                  ),
                },
                { key: 'status', header: 'Status', align: 'right', render: (e) => <StatusBadge status={e.status} kind="enquiry" /> },
              ]}
            />
          </Panel>
        </div>

        <div>
          <Panel title="Money received" actions={<Link to="/admin/payments" className="link text-sm">{t('Payment history')}</Link>}>
            {loading ? (
              <div className="skeleton" style={{ height: 150 }} />
            ) : (
              <dl className="dash-money">
                <div>
                  <dt>{t('Today')}</dt>
                  <dd>{formatINR(c.today)}</dd>
                </div>
                <div>
                  <dt>{t('Last 7 days')}</dt>
                  <dd>{formatINR(c.week)}</dd>
                </div>
                <div>
                  <dt>{t('This month')}</dt>
                  <dd>{formatINR(c.month)}</dd>
                </div>
                <div>
                  <dt>{t('Payment links not paid yet')}</dt>
                  <dd className={c.pending ? 'is-due' : ''}>
                    {formatINR(c.pending)}
                    {c.pendingCount ? <span className="text-xs muted"> · {c.pendingCount}</span> : null}
                  </dd>
                </div>
              </dl>
            )}
          </Panel>

          <Panel title="Shortcuts">
            <div className="dash-shortcuts">
              <Link to="/admin/enquiries/new" className="dash-shortcut">
                <Store size={20} aria-hidden="true" /> {t('Walk-in order')}
              </Link>
              <Link to="/admin/jobs" className="dash-shortcut">
                <Hammer size={20} aria-hidden="true" /> {t('Jobs')}
              </Link>
              <Link to="/admin/enquiries?kind=SIGNAGE" className="dash-shortcut">
                <Signpost size={20} aria-hidden="true" /> {t('Hoarding enquiries')}
              </Link>
              <Link to="/admin/payments" className="dash-shortcut">
                <CreditCard size={20} aria-hidden="true" /> {t('Payments')}
              </Link>
              <Link to="/admin/products" className="dash-shortcut">
                <Package size={20} aria-hidden="true" /> {t('Products & rates')}
              </Link>
              <Link to="/admin/settings" className="dash-shortcut">
                <Settings size={20} aria-hidden="true" /> {t('Settings')}
              </Link>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
};

export default AdminDashboard;
