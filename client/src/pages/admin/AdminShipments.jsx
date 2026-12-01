import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Truck, PackageCheck, ExternalLink } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList, useToast } from '../../components/admin/AdminUI';
import { errorMessage, formatDate } from '../../utils/format';
import { t } from '../../i18n';

const STATUS_TONE = { DELIVERED: 'badge-success', CANCELLED: 'badge-danger', FAILED: 'badge-danger', SHIPPED: 'badge-gold', IN_TRANSIT: 'badge-gold', OUT_FOR_DELIVERY: 'badge-gold', DISPATCHED: 'badge-gold' };

const AdminShipments = () => {
  const list = useAdminList(adminService.getAdminShipments, { filterKeys: ['status'] });
  const { query, set } = list;
  const [busy, setBusy] = useState('');
  const [toast, toastNode] = useToast();

  const act = async (id, fn, msg) => {
    setBusy(id);
    try {
      await fn();
      toast(msg);
      await list.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <PageHeader title={t("Shipments")} description={t("Create shipments from an order’s page. Track and update them here.")} />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Order, shipment, AWB or courier")} label={t("Search shipments")} />
        <FilterSelect
          label={t("Status")}
          value={query.status}
          onChange={(v) => set({ status: v })}
          options={[['', 'All statuses'], ['PACKED', 'Packed'], ['SHIPPED', 'Shipped'], ['IN_TRANSIT', 'In transit'], ['OUT_FOR_DELIVERY', 'Out for delivery'], ['DELIVERED', 'Delivered'], ['CANCELLED', 'Cancelled']]}
        />
      </Toolbar>
      <DataTable
        caption="Shipments"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: 'No shipments yet', message: 'Open an order and choose “Create shipment”.' }}
        columns={[
          {
            key: 'shipment',
            header: 'Shipment',
            render: (s) => (
              <div>
                <span className="cell-title">{s.shipmentNumber}</span>
                <div className="cell-sub">
                  <Link to={`/admin/orders/${s.orderNumber}`} className="link">
                    #{s.orderNumber}
                  </Link>{' '}
                  · {formatDate(s.createdAt)}
                </div>
              </div>
            ),
          },
          { key: 'customer', header: 'Customer', hideOnMobile: true, render: (s) => (s.user ? `${s.user.firstName} ${s.user.lastName}` : '—') },
          {
            key: 'courier',
            header: 'Courier',
            render: (s) => (
              <div>
                <div>{s.carrier || '—'}</div>
                {s.awbNumber && <div className="cell-sub">AWB {s.awbNumber}</div>}
              </div>
            ),
          },
          { key: 'status', header: 'Status', render: (s) => <span className={`badge ${STATUS_TONE[s.shipmentStatus] || 'badge-info'}`}>{String(s.shipmentStatus).replace(/_/g, ' ').toLowerCase()}</span> },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (s) => (
              <div className="cell-actions">
                {['PENDING', 'PACKED'].includes(s.shipmentStatus) && (
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy === s._id} onClick={() => act(s._id, () => adminService.dispatchAdminShipment(s._id, {}), 'Marked as dispatched')}>
                    <Truck size={14} /> {t("Dispatch")}
                  </button>
                )}
                {['SHIPPED', 'DISPATCHED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(s.shipmentStatus) && (
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy === s._id} onClick={() => act(s._id, () => adminService.deliverAdminShipment(s._id, {}), 'Marked as delivered')}>
                    <PackageCheck size={14} /> {t("Delivered")}
                  </button>
                )}
                {s.trackingUrl && (
                  <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm btn-icon" aria-label={t("Open courier tracking")}>
                    <ExternalLink size={15} />
                  </a>
                )}
              </div>
            ),
          },
        ]}
      />
      {toastNode}
    </>
  );
};

export default AdminShipments;
