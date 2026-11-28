import React, { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Link2, Star, Trash2, ArrowLeft, ArrowRight } from 'lucide-react';
import { categoryService } from '../../services/categoryService';
import { Field } from '../ui';
import { Panel } from './AdminUI';
import { discountPercent } from '../../utils/format';

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const lines = (arr) => (Array.isArray(arr) ? arr.join('\n') : '');
const splitLines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

/** Resize an uploaded image in the browser so stored images stay small. */
export const compressImage = (file, maxSize = 1400, quality = 0.85) =>
  new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Please choose an image file.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not read the image.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/webp', quality).startsWith('data:image/webp') ? canvas.toDataURL('image/webp', quality) : canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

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
  costPrice: p.costPrice ?? '',
  hsnCode: p.hsnCode || '',
  gstRate: p.gstRate ?? 0,
  taxInclusive: p.taxInclusive !== false,
  stockQuantity: p.stockQuantity ?? 10,
  lowStockThreshold: p.lowStockThreshold ?? 5,
  trackInventory: p.trackInventory !== false,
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

export const toPayload = (f) => ({
  name: f.name.trim(),
  slug: f.slug.trim() || slugify(f.name),
  sku: f.sku.trim().toUpperCase(),
  category: f.category,
  brand: f.brand.trim(),
  shortDescription: f.shortDescription.trim(),
  description: f.description.trim(),
  mrp: Number(f.mrp),
  sellingPrice: Number(f.sellingPrice),
  costPrice: Number(f.costPrice) || 0,
  hsnCode: f.hsnCode.trim(),
  gstRate: Number(f.gstRate) || 0,
  taxInclusive: f.taxInclusive,
  stockQuantity: Number(f.stockQuantity),
  lowStockThreshold: Number(f.lowStockThreshold),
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
});

const validate = (f) => {
  const e = {};
  if (!f.name.trim()) e.name = 'Enter a product name';
  if (!f.sku.trim()) e.sku = 'Enter a SKU';
  if (!f.category) e.category = 'Choose a category';
  if (!f.description.trim()) e.description = 'Add a description';
  if (f.mrp === '' || Number(f.mrp) < 0) e.mrp = 'Enter the MRP';
  if (f.sellingPrice === '' || Number(f.sellingPrice) < 0) e.sellingPrice = 'Enter the selling price';
  if (Number(f.sellingPrice) > Number(f.mrp)) e.sellingPrice = 'Selling price can’t be more than MRP';
  if (!Number.isInteger(Number(f.stockQuantity)) || Number(f.stockQuantity) < 0) e.stockQuantity = 'Enter a whole number, 0 or more';
  if (Number(f.gstRate) < 0 || Number(f.gstRate) > 28) e.gstRate = 'GST rate must be between 0 and 28';
  if (!f.images.length) e.images = 'Add at least one photo';
  return e;
};

const Switch = ({ label, checked, onChange, hint }) => (
  <label className="switch">
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>
      {label}
      {hint && <span className="field-hint" style={{ display: 'block', fontWeight: 400 }}>{hint}</span>}
    </span>
  </label>
);

const ImageManager = ({ images, onChange, error }) => {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState('');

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
    if (!/^https?:\/\//i.test(v)) return setUploadError('Image links must start with http:// or https://');
    onChange([...images, v]);
    setUrl('');
    setUploadError('');
  };
  const move = (i, d) => {
    const next = [...images];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };

  return (
    <div className="stack" style={{ '--stack': 'var(--space-3)' }}>
      <div className="image-picker">
        {images.map((src, i) => (
          <div key={`${i}-${src.slice(-24)}`} className="image-tile">
            <img src={src} alt={`Product image ${i + 1}`} />
            <div className="image-tile-actions">
              {i > 0 && (
                <button type="button" onClick={() => move(i, -1)} aria-label={`Move image ${i + 1} earlier`}>
                  <ArrowLeft size={14} />
                </button>
              )}
              {i < images.length - 1 && (
                <button type="button" onClick={() => move(i, 1)} aria-label={`Move image ${i + 1} later`}>
                  <ArrowRight size={14} />
                </button>
              )}
              <button type="button" onClick={() => onChange(images.filter((_, j) => j !== i))} aria-label={`Remove image ${i + 1}`}>
                <Trash2 size={14} />
              </button>
            </div>
            {i === 0 && (
              <span className="badge badge-gold">
                <Star size={10} /> Main
              </span>
            )}
          </div>
        ))}
        <label className="image-add">
          {busy ? <span className="spinner" aria-hidden="true" /> : <ImagePlus size={22} aria-hidden="true" />}
          {busy ? 'Processing…' : 'Upload photos'}
          <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => e.target.files?.length && addFiles(Array.from(e.target.files))} />
        </label>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <div className="input-group" style={{ flex: 1 }}>
          <Link2 size={16} aria-hidden="true" />
          <input className="input input-sm" type="url" placeholder="…or paste an image link (https://)" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Image link" />
        </div>
        <button type="button" className="btn btn-sm" onClick={addUrl} disabled={!url.trim()}>
          Add link
        </button>
      </div>
      <p className="field-hint">The first photo is the main image on product cards. Uploads are resized automatically.</p>
      {(error || uploadError) && <p className="field-error">{uploadError || error}</p>}
    </div>
  );
};

/**
 * Shared create/edit product form. `onSubmit(payload)` must throw an Error with a readable
 * message on failure.
 */
const ProductForm = ({ initial, onSubmit, submitLabel = 'Save product', onCancel }) => {
  const [f, setF] = useState(() => toForm(initial));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.slug));
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    categoryService
      .getAllCategoriesAdmin()
      .then((res) => setCategories(Array.isArray(res.data) ? res.data : res.data?.categories || []))
      .catch(() => setCategories([]));
  }, []);

  const set = (k) => (e) => {
    const v = e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
    setF((prev) => ({ ...prev, [k]: v, ...(k === 'name' && !slugTouched ? { slug: slugify(v) } : {}) }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const off = useMemo(() => discountPercent(f.sellingPrice, f.mrp), [f.sellingPrice, f.mrp]);
  const margin = Number(f.costPrice) > 0 && Number(f.sellingPrice) > 0 ? Math.round(((f.sellingPrice - f.costPrice) / f.sellingPrice) * 100) : null;

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(f);
    setErrors(found);
    if (Object.keys(found).length) {
      setServerError('Please fix the highlighted fields.');
      setTimeout(() => document.querySelector('[aria-invalid="true"], .field-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    setBusy(true);
    setServerError('');
    try {
      await onSubmit(toPayload(f));
    } catch (err) {
      setServerError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="admin-grid-2">
        <div>
          <Panel title="Basics">
            <div className="form-grid">
              <Field label="Product name" required error={errors.name} className="span-2">
                <input className="input" value={f.name} onChange={set('name')} />
              </Field>
              <Field label="URL slug" hint={`/product/${f.slug || '…'}`}>
                <input
                  className="input"
                  value={f.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    set('slug')({ target: { value: slugify(e.target.value), type: 'text' } });
                  }}
                />
              </Field>
              <Field label="SKU" required error={errors.sku}>
                <input className="input" value={f.sku} onChange={set('sku')} placeholder="e.g. MUG-WHITE-001" style={{ textTransform: 'uppercase' }} />
              </Field>
              <Field label="Category" required error={errors.category}>
                <select className="select" value={f.category} onChange={set('category')}>
                  <option value="">Choose a category</option>
                  {categories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                      {c.isActive === false ? ' (hidden)' : ''}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Brand">
                <input className="input" value={f.brand} onChange={set('brand')} />
              </Field>
              <Field label="Short description" hint="One line shown on product cards" className="span-2">
                <input className="input" maxLength={160} value={f.shortDescription} onChange={set('shortDescription')} />
              </Field>
              <Field label="Description" required error={errors.description} className="span-2" hint="Separate paragraphs with a blank line">
                <textarea className="textarea" style={{ minHeight: 150 }} value={f.description} onChange={set('description')} />
              </Field>
            </div>
          </Panel>

          <Panel title="Photos">
            <ImageManager images={f.images} onChange={(images) => set('images')(images)} error={errors.images} />
          </Panel>

          <Panel title="Details shown to customers">
            <div className="form-grid">
              <Field label="Highlights" hint="One per line" className="span-2">
                <textarea className="textarea" value={f.benefits} onChange={set('benefits')} placeholder={'Printed with your photo\nDishwasher safe'} />
              </Field>
              <Field label="Materials" hint="One per line, e.g. Ceramic">
                <textarea className="textarea" value={f.ingredients} onChange={set('ingredients')} />
              </Field>
              <Field label="Size & dimensions" hint="e.g. 11 oz, 9.5 cm tall">
                <textarea className="textarea" value={f.allergenInformation} onChange={set('allergenInformation')} />
              </Field>
              <Field label="Care instructions" className="span-2">
                <textarea className="textarea" value={f.howToUse} onChange={set('howToUse')} />
              </Field>
              <Field label="Personalisation" hint="e.g. One photo and up to 20 characters of text">
                <input className="input" value={f.nutritionalInformation} onChange={set('nutritionalInformation')} />
              </Field>
              <Field label="Care note">
                <input className="input" value={f.disclaimer} onChange={set('disclaimer')} />
              </Field>
              <Field label="Country of origin">
                <input className="input" value={f.countryOfOrigin} onChange={set('countryOfOrigin')} />
              </Field>
            </div>
          </Panel>

          <Panel title="Search engines">
            <div className="form-grid">
              <Field label="Page title" hint={`${f.seoTitle.length}/60 characters`} className="span-2">
                <input className="input" maxLength={70} value={f.seoTitle} onChange={set('seoTitle')} placeholder={f.name} />
              </Field>
              <Field label="Meta description" hint={`${f.seoDescription.length}/160 characters`} className="span-2">
                <textarea className="textarea" maxLength={200} value={f.seoDescription} onChange={set('seoDescription')} placeholder={f.shortDescription} />
              </Field>
            </div>
          </Panel>

          <details className="card admin-panel" style={{ marginTop: 'var(--space-5)' }}>
            <summary className="card-header" style={{ cursor: 'pointer' }}>
              <span className="card-title">Optional showcase section</span>
            </summary>
            <div className="card-body stack">
              <Switch label="Show promo image slider" checked={f.showPromoSlider} onChange={set('showPromoSlider')} hint="Wide banner images below the product details" />
              {f.showPromoSlider && (
                <Field label="Slider image links" hint="One https:// link per line">
                  <textarea className="textarea" value={f.promoSliderImages} onChange={set('promoSliderImages')} />
                </Field>
              )}
            </div>
          </details>
        </div>

        <div>
          <Panel title="Visibility">
            <div className="stack">
              <Switch label="Visible in store" checked={f.isActive} onChange={set('isActive')} hint="Hidden products can’t be bought" />
              <Switch label="Bestseller" checked={f.isFeatured} onChange={set('isFeatured')} hint="Featured on the home page" />
            </div>
          </Panel>

          <Panel title="Pricing">
            <div className="form-grid">
              <Field label="MRP (₹)" required error={errors.mrp}>
                <input className="input" type="number" inputMode="decimal" min="0" step="0.01" value={f.mrp} onChange={set('mrp')} />
              </Field>
              <Field label="Selling price (₹)" required error={errors.sellingPrice} hint={off ? `${off}% off MRP` : undefined}>
                <input className="input" type="number" inputMode="decimal" min="0" step="0.01" value={f.sellingPrice} onChange={set('sellingPrice')} />
              </Field>
              <Field label="Cost price (₹)" hint={margin !== null ? `${margin}% margin · admin only` : 'Admin only'} className="span-2">
                <input className="input" type="number" inputMode="decimal" min="0" step="0.01" value={f.costPrice} onChange={set('costPrice')} />
              </Field>
              <Field label="HSN code" hint="Look up your product’s HSN code on the GST portal">
                <input className="input" value={f.hsnCode} onChange={set('hsnCode')} />
              </Field>
              <Field label="GST rate (%)" error={errors.gstRate}>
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
          </Panel>

          <Panel title="Stock">
            <div className="stack">
              <Switch label="Track stock" checked={f.trackInventory} onChange={set('trackInventory')} hint="Turn off for made-to-order items with no limit" />
              <div className="form-grid">
                <Field label="In stock" required error={errors.stockQuantity}>
                  <input className="input" type="number" inputMode="numeric" min="0" step="1" value={f.stockQuantity} onChange={set('stockQuantity')} />
                </Field>
                <Field label="Low-stock alert at">
                  <input className="input" type="number" inputMode="numeric" min="0" step="1" value={f.lowStockThreshold} onChange={set('lowStockThreshold')} />
                </Field>
              </div>
            </div>
          </Panel>
        </div>
      </div>

      <div className="admin-form-actions">
        {serverError && (
          <p className="field-error" role="alert" style={{ marginRight: 'auto', alignSelf: 'center' }}>
            {serverError}
          </p>
        )}
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} {submitLabel}
        </button>
      </div>
    </form>
  );
};

export default ProductForm;
