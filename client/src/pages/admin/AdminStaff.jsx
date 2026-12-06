import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, CalendarCheck, IndianRupee, KeyRound } from 'lucide-react';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useToast } from '../../components/admin/AdminUI';
import { StaffFormModal } from '../../components/staff/StaffModals';
import { listStaff } from '../../services/staffService';
import { errorMessage, formatINR } from '../../utils/format';
import { ROLE_LABEL } from '../../utils/permissions';
import { ATT } from '../../utils/staff';
import { useT } from '../../i18n';

/** Balance with a worker: what the shop still has to pay, or advance to recover. */
export const BalanceText = ({ value }) => {
  const { t } = useT();
  if (!value) return <span className="muted">{t('Settled')}</span>;
  return value > 0 ? (
    <span>
      <strong>{formatINR(value)}</strong> <span className="text-xs muted">{t('to pay')}</span>
    </span>
  ) : (
    <span className="text-warning">
      <strong>{formatINR(-value)}</strong> <span className="text-xs">{t('advance')}</span>
    </span>
  );
};

/** Staff list: everyone working at the shop, today's attendance, salary balance and login. */
const AdminStaff = () => {
  const { t } = useT();
  const navigate = useNavigate();
  const [toast, toastNode] = useToast();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    setError('');
    listStaff({ status: status || undefined, search: search || undefined })
      .then((res) => setRows(res.data))
      .catch((err) => setError(errorMessage(err, 'Could not load staff.')));
  }, [status, search]);
  useEffect(() => {
    const timer = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  return (
    <>
      <PageHeader
        title="Staff"
        description="Your workers: work, pay, attendance, salary account and login."
        actions={
          <>
            <Link to="/admin/attendance" className="btn btn-sm">
              <CalendarCheck size={15} /> {t('Attendance')}
            </Link>
            <Link to="/admin/salary" className="btn btn-sm">
              <IndianRupee size={15} /> {t('Salary')}
            </Link>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
              <Plus size={15} /> {t('Add worker')}
            </button>
          </>
        }
      />
      <Toolbar>
        <SearchBox value={search} onChange={setSearch} placeholder="Name or mobile" label="Search staff" />
        <FilterSelect label={t('Status')} value={status} onChange={setStatus} options={[['', 'Working'], ['left', 'Left'], ['all', 'All']]} />
      </Toolbar>
      <DataTable
        caption="Staff"
        loading={rows === null && !error}
        error={error}
        onRetry={load}
        rows={rows || []}
        empty={{ title: 'No staff yet', message: 'Add your workers to keep attendance, salary and the work they do.' }}
        columns={[
          {
            key: 'name',
            header: 'Name',
            render: (s) => (
              <div>
                <Link to={`/admin/staff/${s._id}`} className="cell-title">
                  {s.name}
                </Link>
                <div className="text-xs muted">
                  {t(ROLE_LABEL[s.staffRole] || s.staffRole)}
                  {s.designation ? ` · ${s.designation}` : ''}
                  {!s.isActive && <span className="badge badge-danger" style={{ marginLeft: 6 }}>{t('Left')}</span>}
                </div>
              </div>
            ),
          },
          { key: 'phone', header: 'Mobile', render: (s) => s.phone || '—' },
          {
            key: 'pay',
            header: 'Pay',
            render: (s) => (s.salary ? `${formatINR(s.salary)} ${t(s.payType === 'DAILY' ? '/ day' : '/ month')}` : '—'),
          },
          {
            key: 'today',
            header: 'Today',
            render: (s) => (s.today ? <span className={`badge badge-${ATT[s.today].tone}`}>{t(ATT[s.today].label)}</span> : <span className="text-xs muted">{t('Not marked')}</span>),
          },
          { key: 'balance', header: 'Salary account', align: 'right', render: (s) => <BalanceText value={s.balance} /> },
          {
            key: 'login',
            header: 'Login',
            render: (s) =>
              s.canLogin ? (
                <span className="badge badge-success">
                  <KeyRound size={12} aria-hidden="true" /> {t('Yes')}
                </span>
              ) : (
                <span className="text-xs muted">{t('No')}</span>
              ),
          },
        ]}
      />
      <StaffFormModal
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(s) => {
          setAdding(false);
          toast('Worker added');
          navigate(`/admin/staff/${s._id}`);
        }}
      />
      {toastNode}
    </>
  );
};

export default AdminStaff;
