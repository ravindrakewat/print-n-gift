import React, { useEffect, useState } from 'react';
import { Check, X, Trash2, BadgeCheck, Camera } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, useAdminList, useToast } from '../../components/admin/AdminUI';
import { ConfirmDialog, Rating, Modal } from '../../components/ui';
import { errorMessage, formatDate } from '../../utils/format';
import { t } from '../../i18n';

const TONE = { Pending: 'badge-warning', Approved: 'badge-success', Rejected: 'badge-danger' };

/** The customer's photos on a review. Loaded per review (pending photos are not public). */
const ReviewPhotos = ({ review, onOpen }) => {
  const [images, setImages] = useState(null);
  const count = (review.images || []).length;
  useEffect(() => {
    if (!count) return undefined;
    let alive = true;
    adminService
      .getAdminReview(review._id)
      .then((res) => alive && setImages(res.data?.images || []))
      .catch(() => alive && setImages([]));
    return () => {
      alive = false;
    };
  }, [review._id, review.updatedAt, count]);
  if (!count) return null;
  if (!images) {
    return (
      <p className="text-xs muted row" style={{ gap: 6 }}>
        <Camera size={13} /> {t('{n} photos', { n: count })}…
      </p>
    );
  }
  return (
    <ul className="review-photos" aria-label={t('Customer photos')}>
      {images.map((img, i) => (
        <li key={img._id}>
          <button type="button" onClick={() => onOpen(images, i)} aria-label={t('View photo {n}', { n: i + 1 })}>
            <img src={img.data} alt="" />
          </button>
        </li>
      ))}
    </ul>
  );
};

const AdminReviews = () => {
  const list = useAdminList(adminService.getAdminReviews, { filterKeys: ['status'], limit: 25 });
  const { query, set } = list;
  const [busy, setBusy] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [toast, toastNode] = useToast();
  const [viewing, setViewing] = useState(null);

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
      <PageHeader title={t("Reviews")} description={t("New and edited reviews stay hidden until you approve them.")} />
      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder={t("Review text or name")} label={t("Search reviews")} />
        <FilterSelect label={t("Status")} value={query.status} onChange={(v) => set({ status: v })} options={[['', 'All reviews'], ['Pending', 'Pending'], ['Approved', 'Approved'], ['Rejected', 'Rejected']]} />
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
                <ReviewPhotos review={r} onOpen={(images, index) => setViewing({ images, index })} />
                <div className="cell-sub row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {r.user ? `${r.user.firstName} ${r.user.lastName}` : r.name} · {formatDate(r.createdAt)}
                  {r.isVerifiedPurchase && (
                    <span className="badge badge-success">
                      <BadgeCheck size={11} /> {t("Verified")}
                    </span>
                  )}
                </div>
              </div>
            ),
          },
          { key: 'product', header: 'Product', render: (r) => (r.product ? <a className="link text-sm" href={`/product/${r.product.slug}`} target="_blank" rel="noopener">{r.product.name}</a> : '—') },
          { key: 'status', header: 'Status', render: (r) => <span className={`badge ${TONE[r.status] || ''}`}>{t(r.status)}</span> },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (r) => (
              <div className="cell-actions">
                {r.status !== 'Approved' && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => moderate(r, 'Approved')} disabled={busy === r._id}>
                    <Check size={15} /> {t("Approve")}
                  </button>
                )}
                {r.status !== 'Rejected' && (
                  <button type="button" className="btn btn-sm" onClick={() => moderate(r, 'Rejected')} disabled={busy === r._id}>
                    <X size={15} /> {t("Reject")}
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setDeleting(r)} aria-label={t("Delete review")} style={{ color: 'var(--color-danger)' }}>
                  <Trash2 size={16} />
                </button>
              </div>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("Delete this review?")}
        message="It will be removed permanently and the product rating recalculated."
        confirmLabel="Delete"
        tone="danger"
        busy={busy === 'delete'}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title="Customer photo" size="lg">
        {viewing && (
          <div className="review-photo-view">
            <img src={viewing.images[viewing.index].data} alt="" />
            {viewing.images.length > 1 && (
              <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
                {viewing.images.map((img, i) => (
                  <button key={img._id} type="button" className={`review-photo-dot ${i === viewing.index ? 'is-active' : ''}`} onClick={() => setViewing((v) => ({ ...v, index: i }))} aria-label={t('View photo {n}', { n: i + 1 })}>
                    <img src={img.data} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
      {toastNode}
    </>
  );
};

export default AdminReviews;
