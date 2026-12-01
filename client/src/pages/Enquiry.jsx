import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ImagePlus, X, Trash2, Send, MessageCircle, PhoneCall, Mail, ShieldCheck, Palette, BadgeIndianRupee, Truck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import { productService } from '../services/productService';
import { createEnquiry } from '../services/enquiryService';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { Field, Skeleton } from '../components/ui';
import { errorMessage, formatINR } from '../utils/format';
import { compressImage, whatsappLink } from '../utils/enquiry';
import { getProductImage, handleImageError } from '../utils/imageUtils';
import { t } from '../i18n';

const MAX_FILES = 5;
const DRAFT_KEY = 'printngift_enquiry_contact';
const BUDGETS = ['Under ₹1,000', '₹1,000 – ₹5,000', '₹5,000 – ₹25,000', 'Above ₹25,000', 'Not sure yet'];
const CONTACTS = [
  ['WHATSAPP', MessageCircle, 'WhatsApp', 'Chat, share photos and approve the design'],
  ['CALL', PhoneCall, 'Phone call', 'We call you to discuss the details'],
  ['EMAIL', Mail, 'Email', 'We reply with the mock-up and quote by email'],
];

const readDraft = () => {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};

const today = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

const toItem = (p, quantity = 1) => ({
  productId: p._id || p.product,
  name: p.name,
  slug: p.slug,
  image: p.image || getProductImage(p),
  price: Number(p.sellingPrice ?? p.price ?? 0),
  quantity: Math.max(1, Number(quantity) || 1),
  customization: '',
});

const Enquiry = () => {
  const [params] = useSearchParams();
  const productSlug = params.get('product');
  const fromCart = params.get('from') === 'cart';
  usePageTitle('Request a quote');

  const navigate = useNavigate();
  const { user } = useAuth();
  const { cartItems, cartReady, clearCart } = useCart();
  const settings = useStoreSettings();

  const draft = useMemo(readDraft, []);
  const [items, setItems] = useState([]);
  const [itemsReady, setItemsReady] = useState(!productSlug && !fromCart);
  const [form, setForm] = useState({
    name: draft.name || '',
    phone: draft.phone || '',
    email: draft.email || '',
    preferredContact: draft.preferredContact || 'WHATSAPP',
    city: draft.city || '',
    pincode: draft.pincode || '',
    message: '',
    requiredBy: '',
    budget: '',
  });
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileInput = useRef(null);
  const formRef = useRef(null);

  // Prefill contact details from the signed-in account (only empty fields).
  useEffect(() => {
    if (!user) return;
    setForm((f) => ({
      ...f,
      name: f.name || [user.firstName, user.lastName].filter(Boolean).join(' ') || user.name || '',
      phone: f.phone || user.phone || '',
      email: f.email || user.email || '',
    }));
  }, [user]);

  // Load the product being enquired about, or the cart contents.
  useEffect(() => {
    let active = true;
    if (productSlug) {
      setItemsReady(false);
      productService
        .getProductBySlug(productSlug)
        .then((res) => active && setItems([toItem(res.data, params.get('qty'))]))
        .catch(() => active && setItems([]))
        .finally(() => active && setItemsReady(true));
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productSlug]);

  useEffect(() => {
    if (!fromCart || productSlug || !cartReady) return;
    setItems(cartItems.map((i) => toItem(i, i.quantity)));
    setItemsReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromCart, cartReady]);

  const set = (key) => (e) => {
    const value = e?.target ? e.target.value : e;
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((er) => ({ ...er, [key]: '' }));
  };

  const updateItem = (index, changes) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...changes } : it)));
  const removeItem = (index) => setItems((list) => list.filter((_, i) => i !== index));

  const addFiles = async (fileList) => {
    setFileError('');
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    const room = MAX_FILES - files.length;
    if (room <= 0) {
      setFileError(`You can attach up to ${MAX_FILES} images.`);
      return;
    }
    if (incoming.length > room) setFileError(`Only the first ${room} image(s) were added (maximum ${MAX_FILES}).`);
    setProcessing(true);
    const added = [];
    for (const file of incoming.slice(0, room)) {
      try {
        added.push({ ...(await compressImage(file)), key: `${file.name}-${file.size}-${Math.random()}` });
      } catch (err) {
        setFileError(err.message);
      }
    }
    setFiles((f) => [...f, ...added]);
    setProcessing(false);
  };

  const validate = () => {
    const e = {};
    const digits = form.phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    if (form.name.trim().length < 2) e.name = 'Please enter your name.';
    if (!/^[6-9]\d{9}$/.test(digits)) e.phone = 'Enter a valid 10-digit mobile number.';
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
    if (form.preferredContact === 'EMAIL' && !form.email.trim()) e.email = 'Add your email so we can reply by email.';
    if (form.pincode && !/^\d{6}$/.test(form.pincode)) e.pincode = 'Pincode must be 6 digits.';
    if (!items.length && form.message.trim().length < 10) e.message = 'Describe what you would like made (a sentence or two is enough).';
    items.forEach((it, i) => {
      if (!Number.isInteger(Number(it.quantity)) || Number(it.quantity) < 1) e[`qty-${i}`] = 'Enter a quantity of at least 1.';
    });
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    setServerError('');
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setTimeout(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        email: form.email.trim(),
        message: form.message.trim(),
        requiredBy: form.requiredBy || undefined,
        source: fromCart && !productSlug ? 'CART' : items.length ? 'PRODUCT' : 'GENERAL',
        items: items.map((it) => ({ productId: it.productId, quantity: Number(it.quantity), customization: it.customization.trim() })),
        attachments: files.map(({ name, data }) => ({ name, data })),
      };
      const res = await createEnquiry(payload);
      try {
        const { name, phone, email, preferredContact, city, pincode } = form;
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ name, phone, email, preferredContact, city, pincode }));
      } catch (_) {}
      if (payload.source === 'CART') await clearCart({ silent: true });
      navigate(`/enquiry-sent/${res.data.enquiryNumber}`, { replace: true, state: { enquiry: res.data } });
    } catch (err) {
      setServerError(errorMessage(err, 'We could not send your enquiry. Please try again or contact us on WhatsApp.'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  const responseHours = settings.enquiryResponseHours || 24;
  const wa = whatsappLink(
    settings.whatsappNumber,
    items.length ? `Hi Print-N-Gift! I'd like a quote for: ${items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}` : "Hi Print-N-Gift! I'd like a quote for a custom order."
  );
  const estimate = items.reduce((s, i) => s + (i.price || 0) * (Number(i.quantity) || 0), 0);

  return (
    <div className="container page">
      <Breadcrumbs items={[...(fromCart ? [{ label: 'Quote list', link: '/cart' }] : []), { label: 'Request a quote' }]} />
      <header className="page-hero enquiry-hero">
        <span className="eyebrow">{t("Custom orders")}</span>
        <h1>{t("Tell us what you’d like made")}</h1>
        <p className="lead">
          {t('No payment now. Our team will contact you within {hours} hours, share a design mock-up and the final price. You pay only after you approve.', { hours: responseHours })}
        </p>
      </header>

      <div className="enquiry-layout">
        <form ref={formRef} className="stack enquiry-form" onSubmit={submit} noValidate>
          {serverError && (
            <div className="alert alert-danger" role="alert">
              {serverError}
            </div>
          )}

          {/* 1. Products */}
          {(productSlug || fromCart) && (
            <section className="card enquiry-section" aria-labelledby="enq-products">
              <h2 id="enq-products" className="enquiry-step">
                <span className="step-num">1</span> {t("Products & personalisation")}
              </h2>
              {!itemsReady ? (
                <div className="stack">
                  <Skeleton height={72} />
                </div>
              ) : items.length === 0 ? (
                <p className="muted">
                  No products selected. <Link to="/shop" className="link">{t("Browse products")}</Link> or simply describe your idea below.
                </p>
              ) : (
                <ul className="enquiry-items">
                  {items.map((it, i) => (
                    <li key={it.productId} className="enquiry-item">
                      <img src={it.image} alt="" width="72" height="72" onError={handleImageError(it)} />
                      <div className="enquiry-item-body">
                        <div className="row-between" style={{ alignItems: 'flex-start' }}>
                          <div>
                            <p className="enquiry-item-name">
                              <Link to={`/product/${it.slug}`}>{it.name}</Link>
                            </p>
                            {it.price > 0 && <p className="text-xs muted">From {formatINR(it.price)} each</p>}
                          </div>
                          {items.length > 1 && (
                            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => removeItem(i)} aria-label={`Remove ${it.name}`}>
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                        <div className="enquiry-item-fields">
                          <Field label={t("Quantity")} required error={errors[`qty-${i}`]}>
                            <input
                              className="input input-sm"
                              type="number"
                              inputMode="numeric"
                              min="1"
                              max="100000"
                              value={it.quantity}
                              onChange={(e) => updateItem(i, { quantity: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                            />
                          </Field>
                          <Field label={t("What should we print?")} hint={t("Name, text, colours, size, photo placement…")}>
                            <textarea
                              className="textarea"
                              rows={2}
                              maxLength={1000}
                              value={it.customization}
                              placeholder={t("e.g. “Happy Birthday Riya” in gold, photo on the front")}
                              onChange={(e) => updateItem(i, { customization: e.target.value })}
                            />
                          </Field>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* 2. Idea & references */}
          <section className="card enquiry-section" aria-labelledby="enq-idea">
            <h2 id="enq-idea" className="enquiry-step">
              <span className="step-num">{productSlug || fromCart ? 2 : 1}</span> {t("Your idea & reference photos")}
            </h2>
            <Field
              label={items.length ? 'Anything else we should know?' : 'Describe what you would like made'}
              required={!items.length}
              error={errors.message}
              hint={items.length ? 'Occasion, theme, gift wrapping, delivery address area…' : 'Product, quantity, occasion and any text or design ideas.'}
            >
              <textarea
                className="textarea"
                rows={4}
                maxLength={2000}
                value={form.message}
                onChange={set('message')}
                placeholder={t(items.length ? 'Optional' : 'e.g. 50 printed mugs with our company logo for a team event')}
              />
            </Field>

            <div className="field">
              <span className="field-label">{t("Photos, logos or design references")}</span>
              <div
                className={`dropzone ${dragging ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  addFiles(e.dataTransfer.files);
                }}
              >
                <ImagePlus size={26} aria-hidden="true" />
                <p>
                  <button type="button" className="link" onClick={() => fileInput.current?.click()} disabled={processing || files.length >= MAX_FILES}>
                    {t("Choose images")}
                  </button>{' '}
                  {t("or drag them here")}
                </p>
                <p className="text-xs muted">{t('JPG, PNG or WebP · up to {n} images. Large photos are resized automatically.', { n: MAX_FILES })}</p>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  hidden
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
              {processing && (
                <p className="text-sm muted row" style={{ gap: 8 }}>
                  <span className="spinner" aria-hidden="true" /> {t("Preparing images…")}
                </p>
              )}
              {fileError && <span className="field-error">{fileError}</span>}
              {files.length > 0 && (
                <ul className="thumb-grid" aria-label={t("Attached images")}>
                  {files.map((f, i) => (
                    <li key={f.key}>
                      <img src={f.data} alt={f.name} />
                      <button type="button" onClick={() => setFiles((list) => list.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <span className="field-hint">{t("Have a PDF, CDR or AI file? Send it to us on WhatsApp after submitting.")}</span>
            </div>

            <div className="form-grid">
              <Field label={t("Needed by")} hint={t("Optional — helps us plan production")}>
                <input className="input" type="date" min={today()} value={form.requiredBy} onChange={set('requiredBy')} />
              </Field>
              <div className="field">
                <span className="field-label" id="budget-label">
                  {t("Approximate budget")}
                </span>
                <div className="chip-row chip-wrap" role="radiogroup" aria-labelledby="budget-label">
                  {BUDGETS.map((b) => (
                    <button key={b} type="button" role="radio" aria-checked={form.budget === b} className={`chip ${form.budget === b ? 'is-active' : ''}`} onClick={() => set('budget')(form.budget === b ? '' : b)}>
                      {t(b)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 3. Contact */}
          <section className="card enquiry-section" aria-labelledby="enq-contact">
            <h2 id="enq-contact" className="enquiry-step">
              <span className="step-num">{productSlug || fromCart ? 3 : 2}</span> {t("How can we reach you?")}
            </h2>
            <div className="form-grid">
              <Field label={t("Your name")} required error={errors.name}>
                <input className="input" autoComplete="name" value={form.name} onChange={set('name')} maxLength={80} />
              </Field>
              <Field label={t("Mobile number")} required error={errors.phone} hint={t("We’ll WhatsApp or call this number")}>
                <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} maxLength={16} placeholder="98765 43210" />
              </Field>
              <Field label={t("Email")} error={errors.email} hint={form.preferredContact === 'EMAIL' ? undefined : 'Optional — for the confirmation email'}>
                <input className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} maxLength={120} />
              </Field>
              <div className="form-grid" style={{ gap: 'var(--space-3)' }}>
                <Field label={t("City")}>
                  <input className="input" autoComplete="address-level2" value={form.city} onChange={set('city')} maxLength={80} />
                </Field>
                <Field label={t("Pincode")} error={errors.pincode}>
                  <input className="input" inputMode="numeric" autoComplete="postal-code" value={form.pincode} onChange={(e) => set('pincode')(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                </Field>
              </div>
            </div>

            <fieldset className="choice-list enquiry-contact">
              <legend className="field-label">{t("Preferred way to contact you")}</legend>
              {CONTACTS.map(([value, Icon, label, hint]) => (
                <label key={value} className="choice">
                  <input type="radio" name="preferredContact" value={value} checked={form.preferredContact === value} onChange={set('preferredContact')} />
                  <span className="choice-body">
                    <strong className="row" style={{ gap: 8 }}>
                      <Icon size={16} aria-hidden="true" /> {t(label)}
                    </strong>
                    <span className="text-xs muted">{t(hint)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </section>

          <div className="enquiry-submit">
            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting || processing}>
              {submitting ? <span className="spinner" aria-hidden="true" /> : <Send size={18} />}
              {submitting ? 'Sending…' : 'Send enquiry'}
            </button>
            <p className="text-xs muted">
              {t("By sending, you agree to be contacted about this enquiry. No payment is taken now.")}
            </p>
          </div>
        </form>

        <aside className="stack enquiry-aside" aria-label={t("How it works")}>
          <div className="card enquiry-how">
            <h2 className="card-title">{t("How it works")}</h2>
            <ol className="how-steps">
              <li>
                <span className="how-icon"><Send size={18} /></span>
                <span><strong>{t("Send your idea")}</strong>{t("Products, text, photos — whatever you have.")}</span>
              </li>
              <li>
                <span className="how-icon"><Palette size={18} /></span>
                <span><strong>{t("Free design mock-up")}</strong>{t('We contact you within {hours} hours and share the design.', { hours: responseHours })}</span>
              </li>
              <li>
                <span className="how-icon"><BadgeIndianRupee size={18} /></span>
                <span><strong>{t("Approve & pay")}</strong>{t("Agree the final price. Pay only after you approve.")}</span>
              </li>
              <li>
                <span className="how-icon"><Truck size={18} /></span>
                <span><strong>{t("We print & deliver")}</strong>{t("Quality-checked and delivered to your door.")}</span>
              </li>
            </ol>
            {estimate > 0 && (
              <p className="enquiry-estimate">
                <span className="text-sm muted">{t("Listed price estimate")}</span>
                <strong>{formatINR(estimate)}</strong>
                <span className="text-xs muted">{t("Final price depends on customisation and quantity. Bulk orders get better rates.")}</span>
              </p>
            )}
          </div>

          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="card enquiry-wa">
              <MessageCircle size={22} aria-hidden="true" />
              <span>
                <strong>{t("Prefer to chat?")}</strong>
                <span className="text-sm">{t("Message us on WhatsApp instead")}</span>
              </span>
            </a>
          )}

          <ul className="enquiry-trust">
            <li>
              <ShieldCheck size={16} aria-hidden="true" /> {t("Your photos are used only for your order")}
            </li>
            <li>
              <Sparkles size={16} aria-hidden="true" /> {t("Bulk & corporate orders welcome")}
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
};

export default Enquiry;
