import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Phone, MapPin, Printer, Truck, CalendarClock, ClipboardList, Users, HardHat, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { can, isOwner } from '../../utils/permissions';
import { PageHeader, StatCard, useToast } from '../../components/admin/AdminUI';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import { ErrorState, Skeleton } from '../../components/ui';
import { useT } from '../../i18n';
import { adminListJobs, adminUpdateWork } from '../../services/enquiryService';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { STAGES, STAGE, INSTALL, ymd, todayYmd, tomorrowYmd, jobSummary, jobCardText, teamWhatsappLink } from '../../utils/jobs';

const TABS = [
  ['install', 'Installation', Truck],
  ['print', 'Printing', Printer],
  ['visit', 'Site visits', CalendarClock],
];

const Badge = ({ map, value }) => {
  const { t } = useT();
  const [label, tone] = map[value] || [value, ''];
  return <span className={`badge ${tone ? `badge-${tone}` : ''}`}>{t(label)}</span>;
};

/** One job: who, what, where, when — with the quick actions the team needs. */
const JobCard = ({ job, onStage, busy, showStage = true }) => {
  const { t } = useT();
  const w = job.work || {};
  const s = job.signage || {};
  const card = teamWhatsappLink(w.teamPhone, jobCardText(job, t));
  return (
    <article className="job-card">
      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Link to={`/admin/enquiries/${job.enquiryNumber}`} className="cell-title">
          {job.enquiryNumber}
        </Link>
        <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {w.installStatus && w.installStatus !== 'NOT_NEEDED' && <Badge map={INSTALL} value={w.installStatus} />}
          {job.balanceDue > 0 && <span className="badge badge-danger">{t('Due')} {formatINR(job.balanceDue)}</span>}
        </span>
      </div>
      <p className="job-who">
        <strong>{job.name}</strong>{' '}
        <a className="link" href={`tel:+91${job.phone}`}>
          +91 {job.phone}
        </a>
      </p>
      <p className="job-what">{jobSummary(job, t) || '—'}</p>
      {s.siteAddress && (
        <p className="job-meta">
          <MapPin size={13} aria-hidden="true" />{' '}
          {s.mapLink ? (
            <a className="link" href={s.mapLink} target="_blank" rel="noopener noreferrer">
              {s.siteAddress}
            </a>
          ) : (
            s.siteAddress
          )}
        </p>
      )}
      {(w.assignedStaff || []).length > 0 && (
        <p className="job-meta">
          <HardHat size={13} aria-hidden="true" /> {w.assignedStaff.map((a) => a.name).join(', ')}
        </p>
      )}
      {(w.installDate || w.teamName) && (
        <p className="job-meta">
          <Users size={13} aria-hidden="true" /> {w.teamName || t('No team yet')}
          {w.installDate && ` · ${formatDate(w.installDate)}`}
          {w.installTime && ` · ${t(w.installTime)}`}
        </p>
      )}
      {w.siteVisitDate && (
        <p className="job-meta">
          <CalendarClock size={13} aria-hidden="true" /> {t('Site visit')} {formatDate(w.siteVisitDate)}
        </p>
      )}
      {job.requiredBy && <p className="job-meta">{t('Needed by')} {formatDate(job.requiredBy)}</p>}
      {w.installNote && <p className="job-meta muted">“{w.installNote}”</p>}
      <div className="job-actions">
        {showStage && (
          <select className="select input-sm" value={w.stage || 'NOT_STARTED'} disabled={busy} onChange={(ev) => onStage(job, ev.target.value)} aria-label={t('Printing stage')}>
            {STAGES.map(([v, l]) => (
              <option key={v} value={v}>
                {t(l)}
              </option>
            ))}
          </select>
        )}
        {card && (
          <a className="btn btn-sm btn-whatsapp" href={card} target="_blank" rel="noopener noreferrer" title={t('Send job to team')}>
            <WhatsAppIcon size={14} /> {t('Team')}
          </a>
        )}
        <a className="btn btn-sm btn-icon" href={`tel:+91${job.phone}`} aria-label={t('Call {name}', { name: job.name })}>
          <Phone size={14} />
        </a>
        <Link className="btn btn-sm" to={`/admin/enquiries/${job.enquiryNumber}`}>
          {t('Open')}
        </Link>
      </div>
    </article>
  );
};

const Group = ({ title, tone, jobs, children }) => {
  const { t } = useT();
  if (!jobs.length) return null;
  return (
    <section className="job-group">
      <h2 className={`job-group-title ${tone ? `is-${tone}` : ''}`}>
        {t(title)} <span className="chip-count">{jobs.length}</span>
      </h2>
      <div className="job-grid">{jobs.map(children)}</div>
    </section>
  );
};

/**
 * Jobs board: everything confirmed that the workshop or the installation teams have to do.
 * Installation is grouped by day (overdue, today, tomorrow, later, to schedule), printing by
 * stage, and site visits by date.
 */
const AdminJobs = () => {
  const { t } = useT();
  const [toast, toastNode] = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(() => {
    try {
      return sessionStorage.getItem('jobs_tab') || 'install';
    } catch (_) {
      return 'install';
    }
  });
  const [team, setTeam] = useState('');
  const [worker, setWorker] = useState('');
  const [busy, setBusy] = useState('');
  const { user } = useAuth();
  const ownOnly = !can(user, 'jobs');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminListJobs();
      setData({ jobs: res.data || [], teams: res.teams || [], staff: res.staff || [] });
    } catch (err) {
      setError(errorMessage(err, 'Could not load jobs.'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    try {
      sessionStorage.setItem('jobs_tab', tab);
    } catch (_) {}
  }, [tab]);

  const changeStage = async (job, stage) => {
    setBusy(job.enquiryNumber);
    try {
      await adminUpdateWork(job.enquiryNumber, { stage });
      toast(t('{number}: {stage}', { number: job.enquiryNumber, stage: t(STAGE[stage][0]) }));
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };

  const groups = useMemo(() => {
    const jobs = (data?.jobs || []).filter((j) => !worker || (j.work?.assignedStaff || []).some((a) => String(a.staff) === worker));
    const today = todayYmd();
    const tomorrow = tomorrowYmd();
    const install = jobs.filter((j) => j.work?.installStatus && j.work.installStatus !== 'NOT_NEEDED' && (!team || j.work.teamId === team));
    const open = install.filter((j) => j.work.installStatus === 'SCHEDULED');
    const day = (j) => ymd(j.work.installDate);
    const byDate = (a, b) => day(a).localeCompare(day(b));
    const print = jobs.filter((j) => (j.work?.stage || 'NOT_STARTED') !== 'READY' && j.status !== 'COMPLETED' && j.work?.installStatus !== 'DONE');
    const visits = jobs.filter((j) => j.work?.siteVisitDate && ymd(j.work.siteVisitDate) >= today).sort((a, b) => ymd(a.work.siteVisitDate).localeCompare(ymd(b.work.siteVisitDate)));
    return {
      overdue: open.filter((j) => day(j) && day(j) < today).sort(byDate),
      today: open.filter((j) => day(j) === today),
      tomorrow: open.filter((j) => day(j) === tomorrow),
      later: open.filter((j) => day(j) > tomorrow).sort(byDate),
      toSchedule: install.filter((j) => j.work.installStatus === 'TO_SCHEDULE'),
      done: install.filter((j) => j.work.installStatus === 'DONE').sort((a, b) => new Date(b.work.installedAt) - new Date(a.work.installedAt)),
      print,
      byStage: STAGES.map(([v, l]) => [v, l, print.filter((j) => (j.work?.stage || 'NOT_STARTED') === v)]).filter(([v]) => v !== 'READY'),
      visitsToday: visits.filter((j) => ymd(j.work.siteVisitDate) === today),
      visitsLater: visits.filter((j) => ymd(j.work.siteVisitDate) > today),
    };
  }, [data, team, worker]);

  if (error) return <ErrorState message={error} onRetry={load} />;

  const render = (opts) => (job) => <JobCard key={job.enquiryNumber} job={job} onStage={changeStage} busy={busy === job.enquiryNumber} {...opts} />;

  return (
    <>
      {toastNode}
      <PageHeader
        title={ownOnly ? 'My jobs' : 'Jobs'}
        description={ownOnly ? 'Work given to you or your team. Open a job to update progress and add photos.' : 'Printing on your machine and installation by your teams — all confirmed work in one place.'}
        actions={
          isOwner(user) && (
            <Link to="/admin/settings#teams" className="btn btn-sm">
              <SettingsIcon size={15} /> {t('Teams')}
            </Link>
          )
        }
      />

      <div className="stat-grid">
        <StatCard label="In printing queue" value={data ? groups.print.length : ''} loading={!data} icon={Printer} tone="info" />
        <StatCard label="Installations today" value={data ? groups.today.length : ''} loading={!data} icon={Truck} tone="emerald" hint={data && groups.overdue.length ? t('{n} overdue', { n: groups.overdue.length }) : undefined} />
        <StatCard label="To schedule" value={data ? groups.toSchedule.length : ''} loading={!data} icon={ClipboardList} tone="gold" />
        <StatCard label="Site visits today" value={data ? groups.visitsToday.length : ''} loading={!data} icon={CalendarClock} tone="warning" />
      </div>

      <div className="row-between" style={{ gap: 12, flexWrap: 'wrap', margin: 'var(--space-5) 0 var(--space-3)' }}>
        <div className="chip-row" role="tablist" aria-label={t('Jobs')}>
          {TABS.map(([v, l, Icon]) => (
            <button key={v} type="button" role="tab" aria-selected={tab === v} className={`chip ${tab === v ? 'is-active' : ''}`} onClick={() => setTab(v)}>
              <Icon size={14} aria-hidden="true" /> {t(l)}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {(data?.staff || []).length > 0 && (
          <select className="select input-sm" style={{ width: 'auto' }} value={worker} onChange={(ev) => setWorker(ev.target.value)} aria-label={t('Worker')}>
            <option value="">{t('All workers')}</option>
            {data.staff.map((x) => (
              <option key={x._id} value={x._id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
        {tab === 'install' && !ownOnly && (data?.teams || []).length > 0 && (
          <select className="select input-sm" style={{ width: 'auto' }} value={team} onChange={(ev) => setTeam(ev.target.value)} aria-label={t('Team')}>
            <option value="">{t('All teams')}</option>
            {data.teams.map((x) => (
              <option key={x._id} value={x._id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
        </div>
      </div>

      {!data ? (
        <Skeleton height={300} radius="var(--radius-md)" />
      ) : tab === 'install' ? (
        <>
          <Group title="Overdue" tone="danger" jobs={groups.overdue}>{render({ showStage: false })}</Group>
          <Group title="Today" tone="success" jobs={groups.today}>{render({ showStage: false })}</Group>
          <Group title="Tomorrow" jobs={groups.tomorrow}>{render({ showStage: false })}</Group>
          <Group title="Later" jobs={groups.later}>{render({ showStage: false })}</Group>
          <Group title="To schedule — pick a date and team" tone="warning" jobs={groups.toSchedule}>{render({ showStage: false })}</Group>
          <Group title="Installed (last 7 days)" jobs={groups.done}>{render({ showStage: false })}</Group>
          {!groups.overdue.length && !groups.today.length && !groups.tomorrow.length && !groups.later.length && !groups.toSchedule.length && !groups.done.length && (
            <p className="empty-note">{t('No installations yet. Open an order and tick “Our team will install this” to plan one.')}</p>
          )}
        </>
      ) : tab === 'print' ? (
        <>
          {groups.byStage.map(([v, l, jobs]) => (
            <Group key={v} title={v === 'NOT_STARTED' ? 'Confirmed — not started' : l} tone={v === 'WAITING' ? 'warning' : ''} jobs={jobs}>
              {render({})}
            </Group>
          ))}
          {!groups.print.length && <p className="empty-note">{t('Nothing in the printing queue. Confirmed orders appear here.')}</p>}
        </>
      ) : (
        <>
          <Group title="Today" tone="success" jobs={groups.visitsToday}>{render({ showStage: false })}</Group>
          <Group title="Upcoming" jobs={groups.visitsLater}>{render({ showStage: false })}</Group>
          {!groups.visitsToday.length && !groups.visitsLater.length && <p className="empty-note">{t('No site visits planned. Set a site visit date on an order.')}</p>}
        </>
      )}
    </>
  );
};

export default AdminJobs;
