import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { UserX, UserCheck } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, Panel, DataTable, StatCard, useToast } from '../../components/admin/AdminUI';
import { ConfirmDialog, ErrorState, Skeleton, StatusBadge } from '../../components/ui';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { t } from '../../i18n';

const COUNTED = ['PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED'];

const AdminCustomerDetail = () => {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, toastNode] = useToast();

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminService.getAdminCustomerDetail(id);
      setData(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load this customer.'));
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <Skeleton height={300} radius="var(--radius-md)" />;

  const { customer: c, orders } = data;
  const placed = orders.filter((o) => COUNTED.includes(o.orderStatus));
  const spent = placed.filter((o) => !['REFUNDED', 'REFUND_PENDING'].includes(o.paymentStatus)).reduce((s, o) => s + o.grandTotal, 0);

  const toggle = async () => {
    setBusy(true);
    try {
      await adminService.toggleCustomerStatus(c._id, !c.isActive);
      toast(c.isActive ? 'Account deactivated and signed out' : 'Account reactivated');
      setConfirm(false);
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        back={{ to: '/admin/customers', label: 'Customers' }}
        title={`${c.firstName} ${c.lastName}`}
        description={`Customer since ${formatDate(c.createdAt)}`}
        actions={
          c.role !== 'admin' && (
            <button type="button" className={`btn btn-sm ${c.isActive ? 'btn-danger-outline' : 'btn-primary'}`} onClick={() => setConfirm(true)}>
              {c.isActive ? <UserX size={16} /> : <UserCheck size={16} />} {c.isActive ? 'Deactivate account' : 'Reactivate account'}
            </button>
          )
        }
      />
      <div className="stat-grid">
        <StatCard label={t("Orders placed")} value={placed.length} />
        <StatCard label={t("Total spent")} value={formatINR(spent)} />
        <StatCard label={t("Average order")} value={formatINR(placed.length ? spent / placed.length : 0)} />
      </div>
      <div className="admin-grid-2">
        <Panel title={t("Orders")} padded={false}>
          <DataTable
            rows={orders}
            empty={{ title: 'No orders yet' }}
            columns={[
              {
                key: 'n',
                header: 'Order',
                render: (o) => (
                  <div>
                    <Link to={`/admin/orders/${o.orderNumber}`} className="cell-title">
                      #{o.orderNumber}
                    </Link>
                    <div className="cell-sub">{formatDate(o.createdAt)}</div>
                  </div>
                ),
              },
              { key: 's', header: 'Status', render: (o) => <StatusBadge status={o.orderStatus} /> },
              { key: 'p', header: 'Payment', render: (o) => <StatusBadge status={o.paymentStatus} kind="payment" />, hideOnMobile: true },
              { key: 't', header: 'Total', align: 'right', render: (o) => <strong>{formatINR(o.grandTotal)}</strong> },
            ]}
          />
        </Panel>
        <Panel title={t("Contact")}>
          <dl className="kv">
            <dt>{t("Email")}</dt>
            <dd>
              <a className="link" href={`mailto:${c.email}`}>
                {c.email}
              </a>
            </dd>
            <dt>{t("Phone")}</dt>
            <dd>{c.phone ? <a className="link" href={`tel:${c.phone}`}>{c.phone}</a> : '—'}</dd>
            <dt>{t("Status")}</dt>
            <dd>
              <span className={`badge ${c.isActive ? 'badge-success' : 'badge-danger'}`}>{c.isActive ? 'Active' : 'Deactivated'}</span>
            </dd>
            <dt>{t("Role")}</dt>
            <dd>{c.role}</dd>
          </dl>
        </Panel>
      </div>
      <ConfirmDialog
        open={confirm}
        title={c.isActive ? 'Deactivate this account?' : 'Reactivate this account?'}
        message={c.isActive ? 'They will be signed out everywhere and won’t be able to sign in or place orders until reactivated.' : 'They will be able to sign in and order again.'}
        confirmLabel={c.isActive ? 'Deactivate' : 'Reactivate'}
        tone={c.isActive ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={toggle}
        onCancel={() => setConfirm(false)}
      />
      {toastNode}
    </>
  );
};

export default AdminCustomerDetail;
