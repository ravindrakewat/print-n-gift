import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Hammer } from 'lucide-react';
import { PageHeader, Panel } from '../../components/admin/AdminUI';
import { ErrorState, Spinner } from '../../components/ui';
import { BalanceText } from './AdminStaff';
import { myStaffProfile } from '../../services/staffService';
import { useAuth } from '../../context/AuthContext';
import { errorMessage, formatDate } from '../../utils/format';
import { can, PERMISSIONS, ROLE_LABEL } from '../../utils/permissions';
import { ATT, ATTENDANCE, monthLabel } from '../../utils/staff';
import { useT } from '../../i18n';

/** A worker's own page: this month's attendance, salary account and what they can open. */
const AdminMe = () => {
  const { t } = useT();
  const { user } = useAuth();
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    myStaffProfile()
      .then((res) => setMe(res.data))
      .catch((err) => setError(errorMessage(err, 'Could not load your page.')));
  }, []);

  if (error) return <ErrorState message={error} />;
  if (!me) return <Spinner />;
  if (!me.staff) {
    return (
      <>
        <PageHeader title="My page" />
        <p className="muted">{me.owner ? t('This page is for staff logins.') : t('Your login is not linked to a staff record. Ask the owner.')}</p>
      </>
    );
  }
  const days = Object.keys(me.attendance).sort();
  return (
    <>
      <PageHeader title={t('Namaste, {name}', { name: me.staff.name.split(' ')[0] })} description={`${t(ROLE_LABEL[me.staff.staffRole] || '')}${me.staff.designation ? ` · ${me.staff.designation}` : ''}`} />
      {can(user, 'jobs', 'jobs.own') && (
        <Link to="/admin/jobs" className="btn btn-primary" style={{ marginBottom: 'var(--space-4)' }}>
          <Hammer size={16} /> {t(can(user, 'jobs') ? 'Jobs' : 'My jobs')}
        </Link>
      )}
      <div className="staff-grid">
        <Panel title={t('Attendance · {month}', { month: monthLabel(me.month) })}>
          <p className="text-sm">
            {t('Today')}: {me.today ? <span className={`badge badge-${ATT[me.today].tone}`}>{t(ATT[me.today].label)}</span> : <span className="muted">{t('Not marked')}</span>}
          </p>
          <p className="text-sm">
            {ATTENDANCE.map(([k, , label]) => `${t(label)} ${me.summary[k === 'PRESENT' ? 'present' : k === 'ABSENT' ? 'absent' : k === 'HALF' ? 'half' : k === 'LEAVE' ? 'leave' : 'holiday']}`).join(' · ')}
          </p>
          {days.length > 0 && (
            <div className="slip-days">
              {days.map((d) => (
                <span key={d} className={`is-${ATT[me.attendance[d]].tone}`} title={formatDate(d)}>
                  <small>{Number(d.slice(8))}</small>
                  {t(ATT[me.attendance[d]].short)}
                </span>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Salary account">
          <p className="staff-balance">
            <BalanceText value={me.balance} />
          </p>
          <p className="text-xs muted">{t('Ask the owner for your salary slip.')}</p>
        </Panel>
      </div>
      <Panel title="What you can open">
        <ul className="perm-list text-sm">
          {PERMISSIONS.filter(([p]) => me.permissions.includes(p)).map(([p, label]) => (
            <li key={p}>{t(label)}</li>
          ))}
          {!me.permissions.length && <li className="muted">{t('Only this page.')}</li>}
        </ul>
      </Panel>
    </>
  );
};

export default AdminMe;
