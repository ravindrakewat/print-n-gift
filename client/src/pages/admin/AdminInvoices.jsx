import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, DataTable, useAdminList, useToast } from '../../components/admin/AdminUI';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { t } from '../../i18n';

const AdminInvoices = () => {
  const list = useAdminList(adminService.getAdminInvoices, { filterKeys: ['from', 'to'] });
  const { query, set } = list;
  const [busy, setBusy] = useState('');
  const [toast, toastNode] = useToast();

  const open = async (orderNumber) => {
    setBusy(orderNumber);
    try {
      const blob = await adminService.downloadAdminOrderInvoice(orderNumber);
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      toast(errorMessage(err, 'Could not open the invoice.'), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <PageHeader title={t("Invoices")} description={t("GST invoices are created automatically the first time an order’s invoice is opened.")} />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Invoice, order, name or phone")} label={t("Search invoices")} />
        <label className="row text-sm" style={{ gap: 6 }}>
          {t("From")}
          <input className="input input-sm" type="date" value={query.from} onChange={(e) => set({ from: e.target.value })} style={{ width: 'auto' }} />
        </label>
        <label className="row text-sm" style={{ gap: 6 }}>
          {t("To")}
          <input className="input input-sm" type="date" value={query.to} onChange={(e) => set({ to: e.target.value })} style={{ width: 'auto' }} />
        </label>
      </Toolbar>
      <DataTable
        caption="Invoices"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: 'No invoices yet' }}
        columns={[
          {
            key: 'n',
            header: 'Invoice',
            render: (i) => (
              <div>
                <span className="cell-title">{i.invoiceNumber}</span>
                <div className="cell-sub">{formatDate(i.invoiceDate)}</div>
              </div>
            ),
          },
          {
            key: 'order',
            header: 'Order',
            render: (i) => (
              <Link to={`/admin/orders/${i.orderNumber}`} className="link">
                #{i.orderNumber}
              </Link>
            ),
          },
          { key: 'buyer', header: 'Billed to', hideOnMobile: true, render: (i) => i.buyerSnapshot?.fullName || '—' },
          { key: 'tax', header: 'GST', align: 'right', hideOnMobile: true, render: (i) => formatINR(i.totalTax) },
          { key: 'total', header: 'Total', align: 'right', render: (i) => <strong>{formatINR(i.grandTotal)}</strong> },
          {
            key: 'actions',
            header: 'PDF',
            align: 'right',
            render: (i) => (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => open(i.orderNumber)} disabled={busy === i.orderNumber}>
                {busy === i.orderNumber ? <span className="spinner" aria-hidden="true" /> : <FileDown size={15} />} Open
              </button>
            ),
          },
        ]}
      />
      {toastNode}
    </>
  );
};

export default AdminInvoices;
