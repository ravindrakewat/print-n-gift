import React from 'react';
import { Link } from 'react-router-dom';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList } from '../../components/admin/AdminUI';
import { formatDate, formatINR } from '../../utils/format';
import { t } from '../../i18n';

const AdminCustomers = () => {
  const list = useAdminList(adminService.getAdminCustomers, { filterKeys: ['status'] });
  const { query, set } = list;
  return (
    <>
      <PageHeader title={t("Customers")} description={t("People who have created an account.")} />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Name, email or phone")} label={t("Search customers")} />
        <FilterSelect label={t("Status")} value={query.status} onChange={(v) => set({ status: v })} options={[['', 'All customers'], ['active', 'Active'], ['inactive', 'Deactivated']]} />
      </Toolbar>
      <DataTable
        caption="Customers"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: 'No customers found' }}
        columns={[
          {
            key: 'name',
            header: 'Customer',
            render: (u) => (
              <div className="cell-main">
                <span className="avatar" aria-hidden="true">
                  {(u.firstName || '?').charAt(0).toUpperCase()}
                </span>
                <div style={{ minWidth: 0 }}>
                  <Link to={`/admin/customers/${u._id}`} className="cell-title">
                    {u.firstName} {u.lastName}
                  </Link>
                  <div className="cell-sub truncate">{u.email}</div>
                </div>
              </div>
            ),
          },
          { key: 'phone', header: 'Phone', hideOnMobile: true, render: (u) => u.phone || '—' },
          { key: 'orders', header: 'Orders', align: 'right', render: (u) => u.orderCount ?? 0 },
          { key: 'spent', header: 'Spent', align: 'right', render: (u) => <strong>{formatINR(u.totalSpent)}</strong> },
          { key: 'joined', header: 'Joined', hideOnMobile: true, render: (u) => formatDate(u.createdAt) },
          { key: 'status', header: 'Status', render: (u) => <span className={`badge ${u.isActive ? 'badge-success' : 'badge-danger'}`}>{u.isActive ? 'Active' : 'Deactivated'}</span> },
        ]}
      />
    </>
  );
};

export default AdminCustomers;
