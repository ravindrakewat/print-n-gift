import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Eye, EyeOff, ImagePlus } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, useToast } from '../../components/admin/AdminUI';
import { compressImage } from '../../components/admin/ProductForm';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, Skeleton } from '../../components/ui';
import { errorMessage } from '../../utils/format';
import { t } from '../../i18n';

const BannerForm = ({ initial, onSubmit, onCancel }) => {
  const [f, setF] = useState({
    title: initial?.title || '',
    subtitle: initial?.subtitle || '',
    imageUrl: initial?.imageUrl || '',
    linkUrl: initial?.linkUrl || '/shop',
    position: initial?.position ?? 0,
    isActive: initial?.isActive !== false,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!f.title.trim()) return setError('Enter a headline.');
    if (!f.imageUrl) return setError('Add an image.');
    setBusy(true);
    setError('');
    try {
      await onSubmit({ ...f, title: f.title.trim(), subtitle: f.subtitle.trim(), linkUrl: f.linkUrl.trim() || '/shop', position: Number(f.position) || 0 });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" noValidate>
      <div className="banner-preview">
        {f.imageUrl ? <img src={f.imageUrl} alt="" /> : <span className="muted text-sm">{t("Image preview")}</span>}
        <div>
          <strong>{f.title || 'Your headline'}</strong>
          {f.subtitle && <span>{f.subtitle}</span>}
        </div>
      </div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <label className="btn btn-sm">
          <ImagePlus size={15} /> {t("Upload image")}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const img = await compressImage(file, 2000, 0.85);
                setF((p) => ({ ...p, imageUrl: img }));
              } catch (err) {
                setError(err.message);
              }
            }}
          />
        </label>
        <span className="text-xs muted">{t("Wide images (about 2000 × 900) work best.")}</span>
      </div>
      <div className="form-grid">
        <Field label={t("…or image link")} className="span-2">
          <input className="input" type="url" value={f.imageUrl.startsWith('data:') ? '' : f.imageUrl} onChange={set('imageUrl')} placeholder="https://" />
        </Field>
        <Field label={t("Headline")} required className="span-2">
          <input className="input" value={f.title} onChange={set('title')} maxLength={150} />
        </Field>
        <Field label={t("Subtitle")} className="span-2">
          <input className="input" value={f.subtitle} onChange={set('subtitle')} maxLength={300} />
        </Field>
        <Field label={t("Button link")} hint={t("A page on your site like /shop, or a full https:// link")}>
          <input className="input" value={f.linkUrl} onChange={set('linkUrl')} />
        </Field>
        <Field label={t("Order")} hint={t("Lower shows first")}>
          <input className="input" type="number" value={f.position} onChange={set('position')} />
        </Field>
      </div>
      <label className="switch">
        <input type="checkbox" role="switch" checked={f.isActive} onChange={set('isActive')} /> {t("Show on home page")}
      </label>
      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>
          {t("Cancel")}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} Save banner
        </button>
      </div>
    </form>
  );
};

const AdminBanners = () => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState('');
  const [toast, toastNode] = useToast();

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminService.getAdminBanners();
      setRows(res.data || []);
    } catch (err) {
      setError(errorMessage(err, 'Could not load banners.'));
      setRows([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (data) => {
    try {
      if (editing === 'new') await adminService.createAdminBanner(data);
      else await adminService.updateAdminBanner(editing._id, data);
      toast('Banner saved');
      setEditing(null);
      await load();
    } catch (err) {
      throw new Error(errorMessage(err));
    }
  };

  const toggle = async (b) => {
    setBusy(b._id);
    try {
      await adminService.updateAdminBanner(b._id, { isActive: !b.isActive });
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    setBusy('delete');
    try {
      await adminService.deleteAdminBanner(deleting._id);
      toast('Banner deleted');
      setDeleting(null);
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <PageHeader
        title={t("Home page banners")}
        description={t("Slides in the hero carousel. With no active banners, the built-in slides are shown.")}
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>
            <Plus size={16} /> {t("New banner")}
          </button>
        }
      />
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : rows === null ? (
        <div className="banner-grid">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={240} radius="var(--radius-md)" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="card">
          <EmptyState icon={ImagePlus} title={t("No banners yet")} message="Add a banner to feature a collection or offer on the home page." />
        </div>
      ) : (
        <ul className="banner-grid list-plain">
          {rows.map((b) => (
            <li key={b._id} className={`card banner-card ${b.isActive ? '' : 'is-hidden'}`}>
              <img src={b.imageUrl} alt="" loading="lazy" />
              <div className="card-body stack" style={{ '--stack': 'var(--space-2)' }}>
                <div className="row-between">
                  <strong>{b.title}</strong>
                  <span className={`badge ${b.isActive ? 'badge-success' : ''}`}>{b.isActive ? 'Live' : 'Hidden'}</span>
                </div>
                {b.subtitle && <p className="text-sm muted clamp-2">{b.subtitle}</p>}
                <p className="text-xs muted">
                  Links to {b.linkUrl} · order {b.position}
                </p>
                <div className="row" style={{ gap: 4 }}>
                  <button type="button" className="btn btn-sm" onClick={() => setEditing(b)}>
                    <Pencil size={14} /> {t("Edit")}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggle(b)} disabled={busy === b._id}>
                    {b.isActive ? <EyeOff size={14} /> : <Eye size={14} />} {b.isActive ? 'Hide' : 'Show'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setDeleting(b)} aria-label={`Delete banner ${b.title}`} style={{ color: 'var(--color-danger)', marginLeft: 'auto' }}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'New banner' : 'Edit banner'} size="lg">
        {editing && <BannerForm initial={editing === 'new' ? null : editing} onSubmit={save} onCancel={() => setEditing(null)} />}
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title={t("Delete this banner?")}
        message={deleting?.title}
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

export default AdminBanners;
