import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Eye, EyeOff, ImagePlus } from 'lucide-react';
import { categoryService } from '../../services/categoryService';
import { PageHeader, DataTable, useToast } from '../../components/admin/AdminUI';
import { compressImage } from '../../components/admin/ProductForm';
import { ConfirmDialog, Field, Modal } from '../../components/ui';
import { errorMessage } from '../../utils/format';
import API from '../../services/api';
import { t } from '../../i18n';

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

const CategoryForm = ({ initial, onSubmit, onCancel }) => {
  const [f, setF] = useState({
    name: initial?.name || '',
    slug: initial?.slug || '',
    description: initial?.description || '',
    image: initial?.image || '',
    sortOrder: initial?.sortOrder ?? 0,
    isActive: initial?.isActive !== false,
  });
  const [slugTouched, setSlugTouched] = useState(Boolean(initial));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF((p) => ({ ...p, [k]: v, ...(k === 'name' && !slugTouched ? { slug: slugify(v) } : {}) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError('Enter a category name.');
    setBusy(true);
    setError('');
    try {
      await onSubmit({ ...f, name: f.name.trim(), slug: f.slug || slugify(f.name), sortOrder: Number(f.sortOrder) || 0 });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" noValidate>
      <div className="form-grid">
        <Field label={t("Name")} required>
          <input className="input" value={f.name} onChange={set('name')} autoFocus />
        </Field>
        <Field label={t("URL slug")} hint={`/category/${f.slug || '…'}`}>
          <input
            className="input"
            value={f.slug}
            onChange={(e) => {
              setSlugTouched(true);
              setF((p) => ({ ...p, slug: slugify(e.target.value) }));
            }}
          />
        </Field>
        <Field label={t("Description")} className="span-2" hint={t("Shown at the top of the category page")}>
          <textarea className="textarea" value={f.description} onChange={set('description')} />
        </Field>
        <Field label={t("Display order")} hint={t("Lower numbers appear first")}>
          <input className="input" type="number" value={f.sortOrder} onChange={set('sortOrder')} />
        </Field>
        <div className="field">
          <span className="field-label">{t("Visibility")}</span>
          <label className="switch">
            <input type="checkbox" role="switch" checked={f.isActive} onChange={set('isActive')} /> {t("Visible in store")}
          </label>
        </div>
      </div>
      <div className="field">
        <span className="field-label">{t("Image")}</span>
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {f.image && <img src={f.image} alt="" width="96" height="120" style={{ width: 96, height: 120, objectFit: 'cover', borderRadius: 10 }} />}
          <div className="stack" style={{ flex: 1, minWidth: 220, '--stack': 'var(--space-2)' }}>
            <label className="btn btn-sm" style={{ alignSelf: 'flex-start' }}>
              <ImagePlus size={15} /> {t("Upload image")}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const img = await compressImage(file, 900);
                    setF((p) => ({ ...p, image: img }));
                  } catch (err) {
                    setError(err.message);
                  }
                }}
              />
            </label>
            <input className="input input-sm" type="url" placeholder={t("…or paste an image link")} value={f.image.startsWith('data:') ? '' : f.image} onChange={set('image')} aria-label={t("Image link")} />
            {f.image && (
              <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setF((p) => ({ ...p, image: '' }))}>
                {t("Remove image")}
              </button>
            )}
          </div>
        </div>
      </div>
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
          {busy && <span className="spinner" aria-hidden="true" />} Save category
        </button>
      </div>
    </form>
  );
};

const AdminCategories = () => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState('');
  const [toast, toastNode] = useToast();

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await categoryService.getAllCategoriesAdmin();
      setRows(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setError(errorMessage(err, 'Could not load categories.'));
      setRows([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (data) => {
    try {
      if (editing === 'new') await categoryService.createCategory(data);
      else await categoryService.updateCategory(editing._id, data);
      toast(editing === 'new' ? 'Category created' : 'Category saved');
      setEditing(null);
      await load();
    } catch (err) {
      throw new Error(errorMessage(err));
    }
  };

  const toggle = async (c) => {
    setBusy(c._id);
    try {
      await API.patch(`/categories/${c._id}/status`, { isActive: !c.isActive });
      toast(c.isActive ? `${c.name} hidden` : `${c.name} visible`);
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
      await categoryService.deleteCategory(deleting._id);
      toast('Category deleted');
      setDeleting(null);
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
      setDeleting(null);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <PageHeader
        title={t("Categories")}
        description={t("How products are grouped in the store.")}
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>
            <Plus size={16} /> {t("Add category")}
          </button>
        }
      />
      <DataTable
        caption="Categories"
        loading={rows === null}
        error={error}
        onRetry={load}
        rows={rows || []}
        empty={{ title: 'No categories yet', message: 'Create a category before adding products.' }}
        columns={[
          {
            key: 'name',
            header: 'Category',
            render: (c) => (
              <div className="cell-main">
                <img className="cell-thumb" src={c.image || '/images/placeholder.svg'} alt="" width="44" height="44" loading="lazy" />
                <div>
                  <button type="button" className="cell-title" style={{ textAlign: 'left' }} onClick={() => setEditing(c)}>
                    {c.name}
                  </button>
                  <div className="cell-sub">/{c.slug}</div>
                </div>
              </div>
            ),
          },
          { key: 'description', header: 'Description', hideOnMobile: true, render: (c) => <span className="text-sm muted clamp-2">{c.description || '—'}</span> },
          { key: 'order', header: 'Order', align: 'right', render: (c) => c.sortOrder ?? 0 },
          { key: 'status', header: 'Visibility', render: (c) => <span className={`badge ${c.isActive ? 'badge-success' : ''}`}>{c.isActive ? 'Visible' : 'Hidden'}</span> },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (c) => (
              <div className="cell-actions">
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                  <Pencil size={16} />
                </button>
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => toggle(c)} disabled={busy === c._id} aria-label={c.isActive ? `Hide ${c.name}` : `Show ${c.name}`}>
                  {c.isActive ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setDeleting(c)} aria-label={`Delete ${c.name}`} style={{ color: 'var(--color-danger)' }}>
                  <Trash2 size={16} />
                </button>
              </div>
            ),
          },
        ]}
      />
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'New category' : `Edit ${editing?.name || ''}`} size="lg">
        {editing && <CategoryForm initial={editing === 'new' ? null : editing} onSubmit={save} onCancel={() => setEditing(null)} />}
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.name || 'category'}?`}
        message="Categories that still contain products can’t be deleted — hide them instead."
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

export default AdminCategories;
