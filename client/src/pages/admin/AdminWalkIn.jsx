import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Trash2, Store, IndianRupee } from 'lucide-react';
import api from '../../services/api';
import { productService } from '../../services/productService';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { Field } from '../../components/ui';
import { errorMessage, formatINR } from '../../utils/format';
import { getProductImage, handleImageError } from '../../utils/imageUtils';
import { t } from '../../i18n';

const METHODS = [
  ['CASH', 'Cash'],
  ['UPI', 'UPI'],
  ['BANK', 'Bank transfer'],
  ['OTHER', 'Card / other'],
];

/** Search the catalogue and pick products for the counter order. */
const ProductPicker = ({ onPick }) => {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      productService
        .getProducts({ search: q.trim() || undefined, limit: 8, sort: 'newest' })
        .then((res) => setResults(res.data || []))
        .catch(() => setResults([]));
    }, q ? 300 : 0);
    return () => clearTimeout(timer.current);
  }, [q]);

  return (
    <div className="walkin-picker">
      <div className="input-group">
        <Search size={16} aria-hidden="true" />
        <input
          className="input"
          type="search"
          placeholder={t("Search products by name…")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          aria-label={t("Search products")}
        />
      </div>
      {open && results.length > 0 && (
        <ul className="walkin-results" role="listbox">
          {results.map((p) => (
            <li key={p._id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(p);
                  setQ('');
                  setOpen(false);
                }}
              >
                <img src={getProductImage(p)} alt="" width="36" height="36" onError={handleImageError(p)} />
                <span className="truncate">{p.name}</span>
                <span className="muted text-sm">{formatINR(p.sellingPrice)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/**
 * Walk-in order: a customer at the shop. Enter the details, the agreed total and any money
 * received — the order is created as confirmed and the payment counts in today's collection.
 */
const AdminWalkIn = () => {
  const navigate = useNavigate();
  const [toast, toastNode] = useToast();
  const [form, setForm] = useState({ name: '', phone: '', email: '', message: '', requiredBy: '', total: '', paid: '', method: 'CASH', reference: '' });
  const [items, setItems] = useState([]);
  const [totalTouched, setTotalTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  // Changing a field clears its error, so a fixed value never shows a stale message.
  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((er) => (er[k] ? { ...er, [k]: '' } : er));
  };
  const listTotal = useMemo(() => items.reduce((s, i) => s + (i.price || 0) * (Number(i.quantity) || 0), 0), [items]);
  const total = totalTouched ? form.total : listTotal ? String(listTotal) : form.total;
  const balance = Math.max(0, (Number(total) || 0) - (Number(form.paid) || 0));
  // Checked live against the current total (which can change as products are added).
  const paidError = form.paid !== '' && total !== '' && Number(form.paid) > Number(total) ? 'Received amount is more than the total.' : '';

  const addProduct = (p) => {
    setErrors((er) => ({ ...er, message: '' }));
    setItems((list) =>
      list.some((i) => i.productId === p._id)
        ? list.map((i) => (i.productId === p._id ? { ...i, quantity: String(Number(i.quantity) + 1) } : i))
        : [...list, { productId: p._id, name: p.name, image: getProductImage(p), price: p.sellingPrice || 0, quantity: '1', customization: '' }]
    );
  };
  const updateItem = (idx, changes) => setItems((list) => list.map((it, i) => (i === idx ? { ...it, ...changes } : it)));

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    const digits = form.phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    if (form.name.trim().length < 2) e.name = 'Enter the customer’s name.';
    if (!/^[6-9]\d{9}$/.test(digits)) e.phone = 'Enter a valid 10-digit mobile number.';
    if (!items.length && form.message.trim().length < 3) e.message = 'Add a product or describe the item.';
    setErrors(e);
    if (Object.keys(e).length || paidError) return;

    setBusy(true);
    try {
      const res = await api.post('/admin/enquiries', {
        name: form.name.trim(),
        phone: digits,
        email: form.email.trim(),
        message: form.message.trim(),
        requiredBy: form.requiredBy || undefined,
        items: items.map((i) => ({ productId: i.productId, quantity: Math.max(1, Number(i.quantity) || 1), customization: i.customization.trim() })),
        quotedAmount: total === '' ? null : Number(total),
        payment: Number(form.paid) > 0 ? { amount: Number(form.paid), method: form.method, reference: form.reference.trim() } : undefined,
      });
      navigate(`/admin/enquiries/${res.data.data.enquiryNumber}`, { state: { created: true } });
    } catch (err) {
      toast(errorMessage(err, 'Could not create the order.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      {toastNode}
      <PageHeader title={t("Walk-in order")} description={t("For customers at the shop: record what they ordered and the money you received.")} back={{ to: '/admin/enquiries', label: 'Enquiries' }} />
      <div className="admin-grid-2">
        <div>
          <Panel title={t("Customer")}>
            <div className="form-grid">
              <Field label={t("Name")} required error={errors.name}>
                <input className="input" value={form.name} onChange={set('name')} maxLength={80} autoFocus />
              </Field>
              <Field label={t("Mobile number")} required error={errors.phone} hint={t("For order updates and the receipt")}>
                <input className="input" type="tel" inputMode="tel" value={form.phone} onChange={set('phone')} maxLength={16} placeholder="98765 43210" />
              </Field>
              <Field label={t("Email")} hint={t("Optional")}>
                <input className="input" type="email" value={form.email} onChange={set('email')} maxLength={120} />
              </Field>
              <Field label={t("Ready by")} hint={t("Optional")}>
                <input className="input" type="date" value={form.requiredBy} onChange={set('requiredBy')} />
              </Field>
            </div>
          </Panel>

          <Panel title={t("What they ordered")}>
            <ProductPicker onPick={addProduct} />
            {items.length > 0 && (
              <ul className="list-plain walkin-items">
                {items.map((it, idx) => (
                  <li key={it.productId}>
                    <img src={it.image} alt="" width="48" height="48" onError={(e) => (e.currentTarget.src = '/images/placeholder.svg')} />
                    <div className="walkin-item-body">
                      <div className="row-between">
                        <strong className="truncate">{it.name}</strong>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setItems((l) => l.filter((_, i) => i !== idx))} aria-label={`Remove ${it.name}`}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="walkin-item-fields">
                        <input className="input input-sm" type="number" min="1" inputMode="numeric" value={it.quantity} onChange={(e) => updateItem(idx, { quantity: e.target.value })} aria-label={t("Quantity")} />
                        <input className="input input-sm" value={it.customization} onChange={(e) => updateItem(idx, { customization: e.target.value })} placeholder={t("Name / text to print")} aria-label={t("Text to print")} maxLength={1000} />
                      </div>
                      <span className="text-xs muted">Listed {formatINR(it.price)} each</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Field label={items.length ? 'Notes' : 'Describe the item'} required={!items.length} error={errors.message} hint={items.length ? 'Optional: size, colour, delivery…' : 'For custom work not in the catalogue, e.g. “Acrylic name plate 12×8, gold letters”'}>
              <textarea className="textarea" rows={3} value={form.message} onChange={set('message')} maxLength={2000} />
            </Field>
          </Panel>
        </div>

        <div>
          <Panel title={t("Price & payment")}>
            <div className="stack">
              <Field label={t("Total price (₹)")} hint={listTotal && !totalTouched ? 'Filled from listed prices — change it to the agreed price' : 'The agreed price for the whole order'}>
                <input
                  className="input"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={total}
                  onChange={(e) => {
                    setTotalTouched(true);
                    setForm((f) => ({ ...f, total: e.target.value }));
                  }}
                />
              </Field>
              <Field label={t("Received now (₹)")} error={paidError} hint={t("Leave empty if nothing was paid yet")}>
                <input className="input" type="number" min="0" inputMode="numeric" value={form.paid} onChange={set('paid')} />
              </Field>
              {Number(total) > 0 && (
                <div className="filter-chips">
                  <button type="button" className="chip" onClick={() => setForm((f) => ({ ...f, paid: String(Number(total)) }))}>
                    Full {formatINR(total)}
                  </button>
                  <button type="button" className="chip" onClick={() => setForm((f) => ({ ...f, paid: String(Math.round(Number(total) / 2)) }))}>
                    Half {formatINR(Math.round(Number(total) / 2))}
                  </button>
                </div>
              )}
              {Number(form.paid) > 0 && (
                <div className="form-grid">
                  <Field label={t("Received by")}>
                    <select className="select" value={form.method} onChange={set('method')}>
                      {METHODS.map(([v, l]) => (
                        <option key={v} value={v}>
                          {t(l)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t("Reference")} hint={t("UPI / UTR, optional")}>
                    <input className="input" value={form.reference} onChange={set('reference')} maxLength={120} />
                  </Field>
                </div>
              )}
              <dl className="pay-summary">
                <div>
                  <dt>{t("Total")}</dt>
                  <dd>{total ? formatINR(total) : '—'}</dd>
                </div>
                <div>
                  <dt>{t("Paid now")}</dt>
                  <dd className="is-paid">{formatINR(form.paid || 0)}</dd>
                </div>
                <div>
                  <dt>{t("Balance")}</dt>
                  <dd className={balance ? 'is-due' : ''}>{total ? formatINR(balance) : '—'}</dd>
                </div>
              </dl>
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
                {busy ? <span className="spinner" aria-hidden="true" /> : <Store size={18} />} Create order
              </button>
              <p className="text-xs muted">
                <IndianRupee size={12} style={{ display: 'inline', verticalAlign: '-1px' }} /> {t("The order is marked confirmed. Any amount received is added to today’s collection. You can print a receipt on the next screen.")}
              </p>
            </div>
          </Panel>
        </div>
      </div>
    </form>
  );
};

export default AdminWalkIn;
