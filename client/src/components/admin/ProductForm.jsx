import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Link2, Star, Trash2, ArrowLeft, ArrowRight, ChevronDown, History } from 'lucide-react';
import { categoryService } from '../../services/categoryService';
import { Field, ConfirmDialog } from '../ui';
import { Panel } from './AdminUI';
import { discountPercent, formatDateTime } from '../../utils/format';
import { optimizeImage } from '../../utils/image';
import { t } from '../../i18n';

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const lines = (arr) => (Array.isArray(arr) ? arr.join('\n') : '');
const splitLines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

/**
 * Resize an uploaded image in the browser so stored images stay small. Returns a data URL
 * (WebP where supported). Used by the product, category and banner forms.
 */
export const compressImage = (file, maxSize = 1400, quality = 0.85) => optimizeImage(file, { maxSize, quality }).then((img) => img.data);

/** Short random code so an automatic SKU never clashes with another product. */
const randomCode = () => Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X');

/** "LED Sign Board" + "K7Q2" -> "LED-SIGN-BOARD-K7Q2" (letters, digits and dashes, max ~24 chars). */
const autoSku = (name, code) => {
  const base = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 18)
    .replace(/-$/, '');
  return base ? `${base}-${code}` : '';
};

const toForm = (p = {}) => ({
  name: p.name || '',
  slug: p.slug || '',
  sku: p.sku || '',
  category: p.category?._id || p.category || '',
  brand: p.brand || 'Print-N-Gift',
  shortDescription: p.shortDescription || '',
  description: p.description || '',
  mrp: p.mrp ?? '',
  sellingPrice: p.sellingPrice ?? '',
  priceUnit: p.priceUnit || 'PIECE',
  costPrice: p.costPrice ?? '',
  hsnCode: p.hsnCode || '',
  gstRate: p.gstRate ?? 0,
  taxInclusive: p.taxInclusive !== false,
  stockQuantity: p.stockQuantity ?? 10,
  lowStockThreshold: p.lowStockThreshold ?? 5,
  // Products are made to order after an enquiry, so new products don't track stock by default.
  trackInventory: p._id ? p.trackInventory !== false : false,
  images: [...new Set([p.thumbnail, ...(p.images || []).map((i) => i.url)].filter(Boolean))],
  ingredients: lines(p.ingredients),
  benefits: lines(p.benefits),
  allergenInformation: p.allergenInformation || '',
  howToUse: p.howToUse || '',
  nutritionalInformation: p.nutritionalInformation || '',
  disclaimer: p.disclaimer ?? '',
  fssaiNumber: p.fssaiNumber || '',
  countryOfOrigin: p.countryOfOrigin || 'INDIA',
  seoTitle: p.seoTitle || '',
  seoDescription: p.seoDescription || '',
  isActive: p.isActive !== false,
  isFeatured: Boolean(p.isFeatured),
  showPromoSlider: Boolean(p.showPromoSlider && p.promoSliderImages?.length),
  promoSliderImages: lines(p.promoSliderImages),
  showBotanicalShowcase: Boolean(p.showBotanicalShowcase && p.botanicalAnimatedImage),
  botanicalTitle: p.botanicalTitle || '',
  botanicalSubtitle: p.botanicalSubtitle || '',
  botanicalAnimatedImage: p.botanicalAnimatedImage || '',
});

/** MRP is optional in the form: left empty, it equals the selling price (no discount shown). */
const mrpOf = (f) => (f.mrp === '' || f.mrp === null ? Number(f.sellingPrice) : Number(f.mrp));

export const toPayload = (f) => {
  const stock = Number(f.stockQuantity);
  return {
    name: f.name.trim(),
    slug: f.slug.trim() || slugify(f.name),
    sku: f.sku.trim().toUpperCase(),
    category: f.category,
    brand: f.brand.trim(),
    shortDescription: f.shortDescription.trim(),
    description: f.description.trim(),
    mrp: mrpOf(f),
    sellingPrice: Number(f.sellingPrice),
    priceUnit: f.priceUnit === 'SQFT' ? 'SQFT' : 'PIECE',
    costPrice: Number(f.costPrice) || 0,
    hsnCode: f.hsnCode.trim(),
    gstRate: Number(f.gstRate) || 0,
    taxInclusive: f.taxInclusive,
    // When stock is not tracked the number is unused; keep it valid for the API.
    stockQuantity: Number.isInteger(stock) && stock >= 0 ? stock : 0,
    lowStockThreshold: Number(f.lowStockThreshold) || 0,
    trackInventory: f.trackInventory,
    thumbnail: f.images[0] || '',
    images: f.images.map((url, i) => ({ url, alt: `${f.name.trim()} — view ${i + 1}`, sortOrder: i })),
    ingredients: splitLines(f.ingredients),
    benefits: splitLines(f.benefits),
    allergenInformation: f.allergenInformation.trim(),
    howToUse: f.howToUse.trim(),
    nutritionalInformation: f.nutritionalInformation.trim(),
    disclaimer: f.disclaimer.trim(),
    fssaiNumber: f.fssaiNumber.trim(),
    countryOfOrigin: f.countryOfOrigin.trim() || 'INDIA',
    seoTitle: f.seoTitle.trim(),
    seoDescription: f.seoDescription.trim(),
    isActive: f.isActive,
    isFeatured: f.isFeatured,
    showPromoSlider: f.showPromoSlider,
    promoSliderImages: splitLines(f.promoSliderImages),
    showBotanicalShowcase: f.showBotanicalShowcase,
    botanicalTitle: f.botanicalTitle.trim(),
    botanicalSubtitle: f.botanicalSubtitle.trim(),
    botanicalAnimatedImage: f.botanicalAnimatedImage.trim(),
  };
};

// Fields that live inside "More details"; an error there opens the section.
const MORE_FIELDS = ['sku', 'slug', 'stockQuantity', 'gstRate'];

const validate = (f) => {
  const e = {};
  if (!f.name.trim()) e.name = 'Enter a product name';
  // The SKU is filled in from the name, so it is only missing on its own if it was cleared.
  if (!f.sku.trim() && f.name.trim()) e.sku = 'Enter a SKU';
  if (!f.category) e.category = 'Choose a category';
  if (!f.description.trim()) e.description = 'Add a description';
  if (f.sellingPrice === '' || Number(f.sellingPrice) < 0) e.sellingPrice = 'Enter the selling price';
  if (f.mrp !== '' && Number(f.mrp) < 0) e.mrp = 'MRP cannot be negative';
  if (f.mrp !== '' && f.sellingPrice !== '' && Number(f.sellingPrice) > Number(f.mrp)) e.sellingPrice = 'Selling price can’t be more than MRP';
  // Stock only matters when it is tracked.
  if (f.trackInventory && (!Number.isInteger(Number(f.stockQuantity)) || f.stockQuantity === '' || Number(f.stockQuantity) < 0)) {
    e.stockQuantity = 'Enter a whole number, 0 or more';
  }
  if (Number(f.gstRate) < 0 || Number(f.gstRate) > 28) e.gstRate = 'GST rate must be between 0 and 28';
  if (!f.images.length) e.images = 'Add at least one photo';
  return e;
};

/** True when the form differs from what it started with (cheap: compares values, not JSON). */
const isDirty = (f, start) =>
  Object.keys(f).some((k) => {
    if (Array.isArray(f[k])) return f[k].length !== start[k].length || f[k].some((v, i) => v !== start[k][i]);
    return String(f[k]) !== String(start[k]);
  });

/* ─── Drafts (M4) ─────────────────────────────────────────────
   The form is saved in this browser while the admin types, so a refresh, a back swipe or a
   lost login does not lose the work. Photos that already belong to the product are stored as
   references; new photos are stored inline when they fit in browser storage. */
const DRAFT_PREFIX = 'png_product_draft:';

const readDraft = (key) => {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
};
const clearDraft = (key) => {
  try {
    localStorage.removeItem(DRAFT_PREFIX + key);
  } catch (_) {}
};
const writeDraft = (key, f, start, base) => {
  const images = f.images.map((src) => {
    const ref = start.images.indexOf(src);
    return ref >= 0 ? { r: ref } : { d: src };
  });
  const draft = { v: 1, base, at: Date.now(), form: { ...f, images } };
  try {
    localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(draft));
    return 'full';
  } catch (_) {
    // Browser storage is full (large new photos): keep the text, drop the new photos.
    try {
      draft.form.images = images.filter((i) => 'r' in i);
      draft.photosDropped = true;
      localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(draft));
      return 'partial';
    } catch (__) {
      return 'failed';
    }
  }
};
const draftToForm = (draft, start) => ({
  ...start,
  ...draft.form,
  images: (draft.form.images || []).map((i) => ('r' in i ? start.images[i.r] : i.d)).filter(Boolean),
});

const Switch = ({ label, checked, onChange, hint }) => (
  <label className="switch">
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>
      {t(label)}
      {hint && <span className="field-hint" style={{ display: 'block', fontWeight: 400 }}>{t(hint)}</span>}
    </span>
  </label>
);

/* ─── Photos (M5) ─────────────────────────────────────────── */
const ImageManager = ({ images, onChange, error }) => {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [removing, setRemoving] = useState(null); // index awaiting confirmation

  const addFiles = async (files) => {
    setBusy(true);
    setUploadError('');
    try {
      const out = [];
      for (const file of files) out.push(await compressImage(file));
      onChange([...images, ...out]);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const addUrl = () => {
    const v = url.trim();
    if (!/^https?:\/\//i.test(v)) return setUploadError(t('Image links must start with http:// or https://'));
    onChange([...images, v]);
    setUrl('');
    setUploadError('');
  };
  const move = (i, d) => {
    const next = [...images];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  const makeMain = (i) => onChange([images[i], ...images.filter((_, j) => j !== i)]);

  return (
    <div className="stack" style={{ '--stack': 'var(--space-3)' }}>
      <div className="image-picker">
        {images.map((src, i) => (
          <div key={`${i}-${src.slice(-24)}`} className="image-tile">
            <div className="image-tile-media">
              <img src={src} alt={t('Product photo {n}', { n: i + 1 })} />
              {i === 0 && (
                <span className="badge badge-gold">
                  <Star size={10} /> {t('Main')}
                </span>
              )}
              <button type="button" className="image-tile-btn image-tile-remove" onClick={() => setRemoving(i)} aria-label={t('Remove photo {n}', { n: i + 1 })}>
                <Trash2 size={18} />
              </button>
            </div>
            <div className="image-tile-actions">
              <button type="button" className="image-tile-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('Move photo {n} earlier', { n: i + 1 })}>
                <ArrowLeft size={18} />
              </button>
              {i === 0 ? (
                <span className="image-tile-main">{t('Main photo')}</span>
              ) : (
                <button type="button" className="image-tile-btn image-tile-setmain" onClick={() => makeMain(i)}>
                  <Star size={16} /> {t('Set as main')}
                </button>
              )}
              <button type="button" className="image-tile-btn" onClick={() => move(i, 1)} disabled={i === images.length - 1} aria-label={t('Move photo {n} later', { n: i + 1 })}>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
        ))}
        <label className="image-add">
          {busy ? <span className="spinner" aria-hidden="true" /> : <ImagePlus size={26} aria-hidden="true" />}
          {busy ? t('Processing…') : images.length ? t('Add more photos') : t('Upload photos')}
          <span className="text-xs muted" style={{ fontWeight: 400 }}>{t('Camera or gallery')}</span>
          <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => e.target.files?.length && addFiles(Array.from(e.target.files))} />
        </label>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="product-image-link" style={{ fontWeight: 500 }}>
          {t('Or add a photo from a link')}
        </label>
        <div className="row" style={{ gap: 8 }}>
          <div className="input-group" style={{ flex: 1, minWidth: 0 }}>
            <Link2 size={16} aria-hidden="true" />
            <input id="product-image-link" className="input input-sm" type="url" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          <button type="button" className="btn btn-sm" onClick={addUrl} disabled={!url.trim()}>
            {t('Add link')}
          </button>
        </div>
      </div>
      <p className="field-hint">{t('The first photo is the main image on product cards. Uploads are resized automatically.')}</p>
      {(error || uploadError) && <p className="field-error">{t(uploadError || error)}</p>}
      <ConfirmDialog
        open={removing !== null}
        title={t('Remove this photo?')}
        message={t('It will be removed from the product when you save.')}
        confirmLabel={t('Remove')}
        tone="danger"
        onConfirm={() => {
          onChange(images.filter((_, j) => j !== removing));
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      >
        {removing !== null && images[removing] && <img src={images[removing]} alt="" className="image-remove-preview" />}
      </ConfirmDialog>
    </div>
  );
};

/**
 * Shared create/edit product form. `onSubmit(payload)` must throw an Error with a readable
 * message on failure. `draftKey` (e.g. "new" or the product id) turns on draft saving.
 */
const ProductForm = ({ initial, onSubmit, submitLabel = 'Save product', onCancel, draftKey }) => {
  const isNew = !initial?._id;
  const start = useMemo(() => toForm(initial), [initial]);
  const draftBase = initial?.updatedAt ? String(initial.updatedAt) : 'new';
  const [f, setF] = useState(start);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.slug));
  const [skuTouched, setSkuTouched] = useState(Boolean(initial?.sku));
  const [skuCode, setSkuCode] = useState(randomCode);
  const [moreOpen, setMoreOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const [draft, setDraft] = useState(() => {
    if (!draftKey) return null;
    const d = readDraft(draftKey);
    if (d && d.base !== draftBase) {
      clearDraft(draftKey); // the product changed since; the draft is out of date
      return null;
    }
    return d;
  });
  const [draftNote, setDraftNote] = useState('');
  const savedRef = useRef(false);

  useEffect(() => {
    categoryService
      .getAllCategoriesAdmin()
      .then((res) => setCategories(Array.isArray(res.data) ? res.data : res.data?.categories || []))
      .catch(() => setCategories([]));
  }, []);

  const dirty = useMemo(() => isDirty(f, start), [f, start]);

  // Save a draft shortly after each change (not while a restore offer is still showing).
  useEffect(() => {
    if (!draftKey || draft || savedRef.current) return undefined;
    const timer = setTimeout(() => {
      if (savedRef.current) return;
      if (!dirty) return clearDraft(draftKey);
      const result = writeDraft(draftKey, f, start, draftBase);
      setDraftNote(result === 'partial' ? 'Draft saved without the new photos (browser storage is full).' : result === 'failed' ? '' : 'Draft saved on this device');
    }, 700);
    return () => clearTimeout(timer);
  }, [f, dirty, draft, draftKey, draftBase, start]);

  // Warn before closing the tab / reloading, and before following a link inside the app.
  useEffect(() => {
    if (!dirty || savedRef.current) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e) => {
      if (savedRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (!window.confirm(t('You have unsaved changes. Leave this page? (A draft is kept on this device.)'))) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  const restoreDraft = () => {
    setF(draftToForm(draft, start));
    if (draft.form.slug !== start.slug) setSlugTouched(true);
    if (draft.form.sku !== start.sku) setSkuTouched(true);
    setDraftNote(draft.photosDropped ? 'Draft restored. New photos could not be kept — please add them again.' : 'Draft restored');
    setDraft(null);
  };
  const discardDraft = () => {
    clearDraft(draftKey);
    setDraft(null);
  };

  const set = useCallback(
    (k) => (e) => {
      const v = e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
      setF((prev) => {
        const next = { ...prev, [k]: v };
        if (k === 'name') {
          if (!slugTouched) next.slug = slugify(v);
          if (!skuTouched) next.sku = autoSku(v, skuCode);
        }
        return next;
      });
      setErrors((x) => (x[k] ? { ...x, [k]: undefined } : x));
    },
    [slugTouched, skuTouched, skuCode]
  );

  const off = useMemo(() => discountPercent(f.sellingPrice, mrpOf(f)), [f]);
  const margin = Number(f.costPrice) > 0 && Number(f.sellingPrice) > 0 ? Math.round(((f.sellingPrice - f.costPrice) / f.sellingPrice) * 100) : null;

  const showErrors = (found, message) => {
    setErrors(found);
    setServerError(message);
    if (MORE_FIELDS.some((k) => found[k])) setMoreOpen(true);
    setTimeout(() => document.querySelector('[aria-invalid="true"], .field-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(f);
    if (Object.keys(found).length) return showErrors(found, 'Please fix the highlighted fields.');
    setBusy(true);
    setServerError('');
    // New products: if the automatic SKU or slug is already used, pick another and try again.
    let form = f;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        savedRef.current = true; // no "unsaved changes" prompt while the page moves on after saving
        await onSubmit(toPayload(form));
        if (draftKey) clearDraft(draftKey);
        return;
      } catch (err) {
        savedRef.current = false;
        const msg = err.message || '';
        const skuTaken = /sku .*already exists/i.test(msg);
        const slugTaken = /slug .*already exists/i.test(msg);
        if (isNew && skuTaken && !skuTouched) {
          const code = randomCode();
          setSkuCode(code);
          form = { ...form, sku: autoSku(form.name, code) };
          setF(form);
          continue;
        }
        if (isNew && slugTaken && !slugTouched) {
          form = { ...form, slug: `${slugify(form.name)}-${attempt + 2}` };
          setF(form);
          continue;
        }
        setBusy(false);
        if (skuTaken) return showErrors({ sku: 'This SKU is already used by another product' }, msg);
        if (slugTaken) return showErrors({ slug: 'This link is already used by another product' }, msg);
        setServerError(msg);
        return;
      }
    }
    setBusy(false);
    setServerError(t('Could not find a free SKU / link. Please change them in More details.'));
    setMoreOpen(true);
  };

  const cancel = () => {
    if (dirty && !window.confirm(t('You have unsaved changes. Leave this page? (A draft is kept on this device.)'))) return;
    onCancel();
  };

  return (
    <form onSubmit={submit} noValidate className="product-form">
      {draft && (
        <div className="alert alert-info product-draft" role="status">
          <History size={18} aria-hidden="true" />
          <span>
            <strong>{t('You have an unsaved draft')}</strong>
            <span className="text-sm"> · {formatDateTime(draft.at)}</span>
          </span>
          <span className="row" style={{ gap: 8, marginLeft: 'auto' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={restoreDraft}>
              {t('Restore draft')}
            </button>
            <button type="button" className="btn btn-sm" onClick={discardDraft}>
              {t('Discard')}
            </button>
          </span>
        </div>
      )}

      <div className="admin-grid-2">
        <div>
          <Panel title={t('Photos')}>
            <ImageManager images={f.images} onChange={(images) => set('images')(images)} error={errors.images} />
          </Panel>

          <Panel title={t('Product details')}>
            <div className="form-grid">
              <Field label={t('Product name')} required error={errors.name} className="span-2">
                <input className="input" value={f.name} onChange={set('name')} autoComplete="off" />
              </Field>
              <Field label={t('Category')} required error={errors.category} className="span-2">
                <select className="select" value={f.category} onChange={set('category')}>
                  <option value="">{t('Choose a category')}</option>
                  {categories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                      {c.isActive === false ? ` (${t('hidden')})` : ''}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('Selling price (₹)')} required error={errors.sellingPrice} hint={off ? t('{n}% off MRP', { n: off }) : undefined}>
                <input className="input" type="number" inputMode="decimal" min="0" step="0.01" value={f.sellingPrice} onChange={set('sellingPrice')} />
              </Field>
              <Field label={t('MRP (₹)')} error={errors.mrp} hint={t('Optional — leave empty if there is no discount')}>
                <input className="input" type="number" inputMode="decimal" min="0" step="0.01" value={f.mrp} onChange={set('mrp')} placeholder={f.sellingPrice !== '' ? String(f.sellingPrice) : ''} />
              </Field>
              <Field label={t('Price is for')} hint={t('Per sq ft for hoardings, flex and boards: the site shows “₹X / sq ft” and a size calculator')} className="span-2">
                <select className="select" value={f.priceUnit} onChange={set('priceUnit')}>
                  <option value="PIECE">{t('Each piece')}</option>
                  <option value="SQFT">{t('Per square foot (sq ft)')}</option>
                </select>
              </Field>
              <Field label={t('Description')} required error={errors.description} className="span-2" hint={t('Separate paragraphs with a blank line')}>
                <textarea className="textarea" style={{ minHeight: 130 }} value={f.description} onChange={set('description')} />
              </Field>
              <Field label={t('Short description')} hint={t('Optional · one line shown on product cards')} className="span-2">
                <input className="input" maxLength={160} value={f.shortDescription} onChange={set('shortDescription')} />
              </Field>
            </div>
          </Panel>
        </div>

        <div>
          <Panel title={t('Visibility')}>
            <div className="stack">
              <Switch label="Visible in store" checked={f.isActive} onChange={set('isActive')} hint="Hidden products can’t be bought" />
              <Switch label="Bestseller" checked={f.isFeatured} onChange={set('isFeatured')} hint="Featured on the home page" />
            </div>
          </Panel>
        </div>
      </div>

      {/* M1: everything else, closed by default */}
      <section className={`card admin-panel product-more ${moreOpen ? 'is-open' : ''}`}>
        <button type="button" className="product-more-toggle" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
          <span>
            <span className="card-title">{t('More details (optional)')}</span>
            <span className="field-hint" style={{ display: 'block' }}>
              {t('Product code & link, customer details, tax, stock, search engines, showcase')}
            </span>
          </span>
          <ChevronDown size={20} aria-hidden="true" style={{ transform: moreOpen ? 'rotate(180deg)' : 'none', flex: 'none' }} />
        </button>

        {moreOpen && (
          <div className="card-body stack product-more-body">
            <h3 className="product-more-heading">{t('Product code & link')}</h3>
            <div className="form-grid">
              <Field label={t('SKU')} required error={errors.sku} hint={isNew && !skuTouched ? t('Created automatically from the name — you can change it') : undefined}>
                <input
                  className="input"
                  value={f.sku}
                  onChange={(e) => {
                    setSkuTouched(true);
                    set('sku')(e);
                  }}
                  placeholder={t('e.g. MUG-WHITE-001')}
                  style={{ textTransform: 'uppercase' }}
                  autoCapitalize="characters"
                />
              </Field>
              <Field label={t('URL slug')} error={errors.slug} hint={`/product/${f.slug || '…'}`}>
                <input
                  className="input"
                  value={f.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    set('slug')({ target: { value: slugify(e.target.value), type: 'text' } });
                  }}
                  autoCapitalize="none"
                />
              </Field>
              <Field label={t('Brand')}>
                <input className="input" value={f.brand} onChange={set('brand')} />
              </Field>
            </div>

            <h3 className="product-more-heading">{t('Details shown to customers')}</h3>
            <div className="form-grid">
              <Field label={t('Highlights')} hint={t('One per line')} className="span-2">
                <textarea className="textarea" value={f.benefits} onChange={set('benefits')} placeholder={'Printed with your photo\nDishwasher safe'} />
              </Field>
              <Field label={t('Materials')} hint={t('One per line, e.g. Ceramic')}>
                <textarea className="textarea" value={f.ingredients} onChange={set('ingredients')} />
              </Field>
              <Field label={t('Size & dimensions')} hint={t('e.g. 11 oz, 9.5 cm tall')}>
                <textarea className="textarea" value={f.allergenInformation} onChange={set('allergenInformation')} />
              </Field>
              <Field label={t('Care instructions')} className="span-2">
                <textarea className="textarea" value={f.howToUse} onChange={set('howToUse')} />
              </Field>
              <Field label={t('Personalisation')} hint={t('e.g. One photo and up to 20 characters of text')}>
                <input className="input" value={f.nutritionalInformation} onChange={set('nutritionalInformation')} />
              </Field>
              <Field label={t('Care note')}>
                <input className="input" value={f.disclaimer} onChange={set('disclaimer')} />
              </Field>
              <Field label={t('Country of origin')}>
                <input className="input" value={f.countryOfOrigin} onChange={set('countryOfOrigin')} />
              </Field>
            </div>

            <h3 className="product-more-heading">{t('Tax & cost')}</h3>
            <div className="form-grid">
              <Field label={t('Cost price (₹)')} hint={margin !== null ? t('{n}% margin · admin only', { n: margin }) : t('Admin only')}>
                <input className="input" type="number" inputMode="decimal" min="0" step="0.01" value={f.costPrice} onChange={set('costPrice')} />
              </Field>
              <Field label={t('HSN code')} hint={t('Look up your product’s HSN code on the GST portal')}>
                <input className="input" value={f.hsnCode} onChange={set('hsnCode')} inputMode="numeric" />
              </Field>
              <Field label={t('GST rate (%)')} error={errors.gstRate}>
                <select className="select" value={f.gstRate} onChange={set('gstRate')}>
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>
                      {r}%
                    </option>
                  ))}
                </select>
              </Field>
              <div className="span-2">
                <Switch label="Prices include GST" checked={f.taxInclusive} onChange={set('taxInclusive')} />
              </div>
            </div>

            <h3 className="product-more-heading">{t('Stock')}</h3>
            <div className="stack">
              <Switch label="Track stock" checked={f.trackInventory} onChange={set('trackInventory')} hint="Turn off for made-to-order items with no limit" />
              {f.trackInventory && (
                <div className="form-grid">
                  <Field label={t('In stock')} required error={errors.stockQuantity}>
                    <input className="input" type="number" inputMode="numeric" min="0" step="1" value={f.stockQuantity} onChange={set('stockQuantity')} />
                  </Field>
                  <Field label={t('Low-stock alert at')}>
                    <input className="input" type="number" inputMode="numeric" min="0" step="1" value={f.lowStockThreshold} onChange={set('lowStockThreshold')} />
                  </Field>
                </div>
              )}
            </div>

            <h3 className="product-more-heading">{t('Search engines')}</h3>
            <div className="form-grid">
              <Field label={t('Page title')} hint={t('{n}/60 characters', { n: f.seoTitle.length })} className="span-2">
                <input className="input" maxLength={70} value={f.seoTitle} onChange={set('seoTitle')} placeholder={f.name} />
              </Field>
              <Field label={t('Meta description')} hint={t('{n}/160 characters', { n: f.seoDescription.length })} className="span-2">
                <textarea className="textarea" maxLength={200} value={f.seoDescription} onChange={set('seoDescription')} placeholder={f.shortDescription} />
              </Field>
            </div>

            <h3 className="product-more-heading">{t('Optional showcase section')}</h3>
            <p className="field-hint" style={{ marginTop: 0 }}>
              {t('A row of wide banner photos shown below the product details on the product page. Leave it off unless you have extra banner images for this product.')}
            </p>
            <Switch label="Show promo image slider" checked={f.showPromoSlider} onChange={set('showPromoSlider')} hint="Wide banner images below the product details" />
            {f.showPromoSlider && (
              <Field label={t('Slider image links')} hint={t('One https:// link per line')}>
                <textarea className="textarea" value={f.promoSliderImages} onChange={set('promoSliderImages')} />
              </Field>
            )}
          </div>
        )}
      </section>

      <div className="admin-form-actions">
        {serverError ? (
          <p className="field-error" role="alert" style={{ marginRight: 'auto', alignSelf: 'center' }}>
            {t(serverError)}
          </p>
        ) : (
          draftNote && (
            <p className="text-xs muted form-draft-note" role="status" title={t(draftNote)}>
              {draftNote === 'Draft saved on this device' ? `✓ ${t('Draft saved')}` : t(draftNote)}
            </p>
          )
        )}
        {onCancel && (
          <button type="button" className="btn" onClick={cancel} disabled={busy}>
            {t('Cancel')}
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} {t(submitLabel)}
        </button>
      </div>
    </form>
  );
};

export default ProductForm;
