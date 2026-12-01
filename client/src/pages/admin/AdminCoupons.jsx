import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import adminService from '../../services/adminService';
import { PageHeader, DataTable, useToast } from '../../components/admin/AdminUI';
import { ConfirmDialog, Field, Modal } from '../../components/ui';
import { errorMessage, formatDate, formatINR } from '../../utils/format';
import { t } from '../../i18n';

const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

const CouponForm = ({ initial, onSubmit, onCancel }) => {
  const [f, setF] = useState({
    code: initial?.code || '',
    discountType: initial?.discountType || 'percentage',
    discountAmount: initial?.discountAmount ?? '',
    maxDiscountAmount: initial?.maxDiscountAmount || '',
    minPurchaseAmount: initial?.minPurchaseAmount || '',
    usageLimit: initial?.usageLimit ?? 100,
    userUsageLimit: initial?.userUsageLimit || '',
    expiryDate: toDateInput(initial?.expiryDate) || toDateInput(Date.now() + 30 * 86400000),
    isActive: initial?.isActive !== false,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const pct = f.discountType === 'percentage';

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit({
        code: f.code.trim().toUpperCase(),
        discountType: f.discountType,
        discountAmount: Number(f.discountAmount),
        maxDiscountAmount: pct ? Number(f.maxDiscountAmount) || 0 : 0,
        minPurchaseAmount: Number(f.minPurchaseAmount) || 0,
        usageLimit: Number(f.usageLimit) || 0,
        userUsageLimit: Number(f.userUsageLimit) || 0,
        expiryDate: new Date(`${f.expiryDate}T23:59:59`).toISOString(),
        isActive: f.isActive,
      });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" noValidate>
      <div className="form-grid">
        <Field label={t("Code")} required hint={t("Letters, numbers, - and _")}>
          <input className="input" value={f.code} onChange={(e) => setF((p) => ({ ...p, code: e.target.value.toUpperCase() }))} placeholder={t("e.g. BIRTHDAY10")} autoFocus />
        </Field>
        <Field label={t("Type")}>
          <select className="select" value={f.discountType} onChange={set('discountType')}>
            <option value="percentage">{t("Percentage off")}</option>
            <option value="fixed">{t("Fixed amount off (₹)")}</option>
          </select>
        </Field>
        <Field label={pct ? 'Discount (%)' : 'Discount (₹)'} required>
          <input className="input" type="number" min="1" max={pct ? 100 : undefined} value={f.discountAmount} onChange={set('discountAmount')} />
        </Field>
        {pct && (
          <Field label={t("Maximum discount (₹)")} hint={t("Leave empty for no cap")}>
            <input className="input" type="number" min="0" value={f.maxDiscountAmount} onChange={set('maxDiscountAmount')} />
          </Field>
        )}
        <Field label={t("Minimum order (₹)")} hint={t("Leave empty for none")}>
          <input className="input" type="number" min="0" value={f.minPurchaseAmount} onChange={set('minPurchaseAmount')} />
        </Field>
        <Field label={t("Expires on")} required>
          <input className="input" type="date" value={f.expiryDate} onChange={set('expiryDate')} />
        </Field>
        <Field label={t("Total uses allowed")} hint={t("0 = unlimited")}>
          <input className="input" type="number" min="0" step="1" value={f.usageLimit} onChange={set('usageLimit')} />
        </Field>
        <Field label={t("Uses per customer")} hint={t("Empty or 0 = unlimited")}>
          <input className="input" type="number" min="0" step="1" value={f.userUsageLimit} onChange={set('userUsageLimit')} />
        </Field>
      </div>
      <label className="switch">
        <input type="checkbox" role="switch" checked={f.isActive} onChange={set('isActive')} /> {t("Active")}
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
          {busy && <span className="spinner" aria-hidden="true" />} Save coupon
        </button>
      </div>
    </form>
  );
};

const couponState = (c) => {
  if (!c.isActive) return ['Inactive', ''];
  if (new Date(c.expiryDate) < new Date()) return ['Expired', 'badge-danger'];
  if (c.usageLimit > 0 && c.usedCount >= c.usageLimit) return ['Used up', 'badge-warning'];
  return ['Active', 'badge-success'];
};

const AdminCoupons = () => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, toastNode] = useToast();

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminService.getAdminCoupons();
      setRows(res.data || []);
    } catch (err) {
      setError(errorMessage(err, 'Could not load coupons.'));
      setRows([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (data) => {
    try {
      if (editing === 'new') await adminService.createAdminCoupon(data);
      else await adminService.updateAdminCoupon(editing._id, data);
      toast(editing === 'new' ? 'Coupon created' : 'Coupon saved');
      setEditing(null);
      await load();
    } catch (err) {
      throw new Error(errorMessage(err));
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await adminService.deleteAdminCoupon(deleting._id);
      toast('Coupon deleted');
      setDeleting(null);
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
        title={t("Coupons")}
        description={t("Discount codes customers can use at checkout.")}
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>
            <Plus size={16} /> {t("New coupon")}
          </button>
        }
      />
      <DataTable
        caption="Coupons"
        loading={rows === null}
        error={error}
        onRetry={load}
        rows={rows || []}
        empty={{ title: 'No coupons yet' }}
        columns={[
          {
            key: 'code',
            header: 'Code',
            render: (c) => (
              <div>
                <button type="button" className="cell-title" style={{ fontFamily: 'ui-monospace, monospace', letterSpacing: '0.05em' }} onClick={() => setEditing(c)}>
                  {c.code}
                </button>
                <div className="cell-sub">
                  {c.discountType === 'percentage'
                    ? `${c.discountAmount}% off${c.maxDiscountAmount ? `, up to ${formatINR(c.maxDiscountAmount)}` : ''}`
                    : `${formatINR(c.discountAmount)} off`}
                  {c.minPurchaseAmount ? ` · min ${formatINR(c.minPurchaseAmount)}` : ''}
                </div>
              </div>
            ),
          },
          { key: 'used', header: 'Used', align: 'right', render: (c) => `${c.usedCount || 0} / ${c.usageLimit > 0 ? c.usageLimit : '∞'}` },
          { key: 'perUser', header: 'Per customer', align: 'right', hideOnMobile: true, render: (c) => (c.userUsageLimit > 0 ? c.userUsageLimit : '∞') },
          { key: 'expiry', header: 'Expires', render: (c) => formatDate(c.expiryDate) },
          {
            key: 'status',
            header: 'Status',
            render: (c) => {
              const [label, tone] = couponState(c);
              return <span className={`badge ${tone}`}>{t(label)}</span>;
            },
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (c) => (
              <div className="cell-actions">
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setEditing(c)} aria-label={`Edit ${c.code}`}>
                  <Pencil size={16} />
                </button>
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setDeleting(c)} aria-label={`Delete ${c.code}`} style={{ color: 'var(--color-danger)' }}>
                  <Trash2 size={16} />
                </button>
              </div>
            ),
          },
        ]}
      />
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'New coupon' : `Edit ${editing?.code || ''}`} size="lg">
        {editing && <CouponForm initial={editing === 'new' ? null : editing} onSubmit={save} onCancel={() => setEditing(null)} />}
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.code || 'coupon'}?`}
        message="Customers will no longer be able to use this code. To pause it instead, edit it and turn off Active."
        confirmLabel="Delete"
        tone="danger"
        busy={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
      {toastNode}
    </>
  );
};

export default AdminCoupons;
