import React, { useState } from 'react';
import { Check, X, Trash2, BadgeCheck } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList, useToast } from '../../components/admin/AdminUI';
import { ConfirmDialog, Rating } from '../../components/ui';
import { errorMessage, formatDate } from '../../utils/format';

const TONE = { Pending: 'badge-warning', Approved: 'badge-success', Rejected: 'badge-danger' };

const AdminReviews = () => {
  const list = useAdminList(adminService.getAdminReviews, { filterKeys: ['status'], limit: 25 });
  const { query, set } = list;
  const [busy, setBusy] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [toast, toastNode] = useToast();

  const moderate = async (r, status) => {
    setBusy(r._id);
    try {
      await adminService.updateReviewStatus(r._id, status);
      toast(status === 'Approved' ? 'Review published' : status === 'Rejected' ? 'Review rejected' : 'Review moved to pending');
      await list.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    setBusy('delete');
    try {
      await adminService.deleteAdminReview(deleting._id);
      toast('Review deleted');
      setDeleting(null);
      await list.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <PageHeader title="Reviews" description="New and edited reviews stay hidden until you approve them." />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder="Review text or name" label="Search reviews" />
        <FilterSelect label="Status" value={query.status} onChange={(v) => set({ status: v })} options={[['', 'All reviews'], ['Pending', 'Pending'], ['Approved', 'Approved'], ['Rejected', 'Rejected']]} />
      </Toolbar>
      <DataTable
        caption="Reviews"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: query.status === 'Pending' ? 'Nothing waiting for moderation' : 'No reviews found' }}
        columns={[
          {
            key: 'review',
            header: 'Review',
            render: (r) => (
              <div style={{ maxWidth: 520, textAlign: 'left' }}>
                <Rating value={r.rating} count={1} showValue={false} />
                {r.title && <div className="cell-title">{r.title}</div>}
                <p className="text-sm" style={{ whiteSpace: 'pre-line' }}>
                  {r.comment}
                </p>
                <div className="cell-sub row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {r.user ? `${r.user.firstName} ${r.user.lastName}` : r.name} · {formatDate(r.createdAt)}
                  {r.isVerifiedPurchase && (
                    <span className="badge badge-success">
                      <BadgeCheck size={11} /> Verified
                    </span>
                  )}
                </div>
              </div>
            ),
          },
          { key: 'product', header: 'Product', render: (r) => (r.product ? <a className="link text-sm" href={`/product/${r.product.slug}`} target="_blank" rel="noopener">{r.product.name}</a> : '—') },
          { key: 'status', header: 'Status', render: (r) => <span className={`badge ${TONE[r.status] || ''}`}>{r.status}</span> },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) => (
              <div className="cell-actions">
                {r.status !== 'Approved' && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => moderate(r, 'Approved')} disabled={busy === r._id}>
                    <Check size={15} /> Approve
                  </button>
                )}
                {r.status !== 'Rejected' && (
                  <button type="button" className="btn btn-sm" onClick={() => moderate(r, 'Rejected')} disabled={busy === r._id}>
                    <X size={15} /> Reject
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setDeleting(r)} aria-label="Delete review" style={{ color: 'var(--color-danger)' }}>
                  <Trash2 size={16} />
                </button>
              </div>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this review?"
        message="It will be removed permanently and the product rating recalculated."
        confirmLabel="Delete"
        tone="danger"
        busy={busy === 'delete'}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
      {toastNode}
    </>
  );
};

export default AdminReviews;
