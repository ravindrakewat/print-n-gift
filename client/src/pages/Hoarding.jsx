import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Printer, Users, MapPin, Ruler, Send, ImagePlus, X, PhoneCall, ShieldCheck, Calculator, Hammer, Palette, CheckCircle2, Plus } from 'lucide-react';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import { productService } from '../services/productService';
import { createEnquiry } from '../services/enquiryService';
import { WhatsAppIcon } from '../components/common/WhatsAppButton';
import { Field, Skeleton } from '../components/ui';
import { useT } from '../i18n';
import { errorMessage, formatINR } from '../utils/format';
import { compressImage, whatsappLink } from '../utils/enquiry';
import { track, trackContact } from '../utils/tracking';
import { getProductImage, handleImageError } from '../utils/imageUtils';

export const SIGNAGE_CATEGORY = 'hoarding-signage';
const MAX_FILES = 4;
const DRAFT_KEY = 'printngift_enquiry_contact';

const readDraft = () => {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};

const USES = ['Shop board', 'Hoarding', 'Flex banner', 'Glow sign / LED board', 'Event / political banner', 'Standee', 'Office signage', 'Vehicle / wall branding'];

/**
 * Landing page for hoardings, flex and shop boards (also the target for Meta ads):
 * what we make, a size → price estimate, and a short enquiry form with the site details.
 */
const Hoarding = () => {
  const { t } = useT();
  usePageTitle(t('Hoarding, Flex & Shop Boards'));
  const navigate = useNavigate();
  const settings = useStoreSettings();
  const draft = useMemo(readDraft, []);
  const formRef = useRef(null);
  const fileInput = useRef(null);

  const [materials, setMaterials] = useState(null);
  const [calc, setCalc] = useState({ material: '', width: '', height: '', quantity: '1' });
  const [form, setForm] = useState({ name: draft.name || '', phone: draft.phone || '', city: draft.city || '', use: '', install: true, siteAddress: '', message: '' });
  const [files, setFiles] = useState([]);
  const [more, setMore] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  // Meta: count visits to this landing page from ads.
  useEffect(() => {
    track('ViewContent', { content_name: 'Hoarding & Signage', content_category: 'hoarding' });
  }, []);

  useEffect(() => {
    productService
      .getProducts({ category: SIGNAGE_CATEGORY, limit: 24, sort: 'priceLow' })
      .then((res) => {
        const list = res.data || [];
        setMaterials(list);
        setCalc((c) => (c.material || !list.length ? c : { ...c, material: list.find((p) => p.priceUnit === 'SQFT')?._id || list[0]._id }));
      })
      .catch(() => setMaterials([]));
  }, []);

  const material = (materials || []).find((m) => m._id === calc.material);
  const w = Number(calc.width) || 0;
  const h = Number(calc.height) || 0;
  const qty = Math.max(1, Number.parseInt(calc.quantity, 10) || 1);
  const area = w > 0 && h > 0 ? Math.round(w * h * qty * 100) / 100 : 0;
  const perSqft = material?.priceUnit === 'SQFT';
  const estimate = area && material ? Math.round(perSqft ? area * material.sellingPrice : qty * material.sellingPrice) : 0;

  const set = (k) => (e) => {
    const v = e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((er) => (er[k] ? { ...er, [k]: '' } : er));
  };
  const setC = (k) => (e) => setCalc((c) => ({ ...c, [k]: e.target.value }));

  const addFiles = async (list) => {
    const room = MAX_FILES - files.length;
    const added = [];
    for (const file of Array.from(list || []).slice(0, Math.max(0, room))) {
      try {
        // eslint-disable-next-line no-await-in-loop
        added.push({ ...(await compressImage(file)), key: `${file.name}-${Math.random()}` });
      } catch (err) {
        setErrors((er) => ({ ...er, files: err.message }));
      }
    }
    setFiles((f) => [...f, ...added]);
  };

  const wa = whatsappLink(
    settings.whatsappNumber,
    t('Hi Print-N-Gift! I need a hoarding / board.') + (area ? ` ${material?.name || ''} ${w}×${h} ft × ${qty}` : '')
  );

  const submit = async (ev) => {
    ev.preventDefault();
    setServerError('');
    const e = {};
    const digits = form.phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    if (form.name.trim().length < 2) e.name = 'Please enter your name.';
    if (!/^[6-9]\d{9}$/.test(digits)) e.phone = 'Enter a valid 10-digit mobile number.';
    setErrors(e);
    if (Object.keys(e).length) {
      setTimeout(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    setBusy(true);
    try {
      const parts = [form.use && `${t('Type')}: ${form.use}`, form.message.trim(), estimate ? `${t('Website estimate')}: ${formatINR(estimate)}` : ''].filter(Boolean);
      const res = await createEnquiry({
        name: form.name.trim(),
        phone: digits,
        city: form.city.trim(),
        preferredContact: 'WHATSAPP',
        source: 'SIGNAGE',
        message: parts.join('\n'),
        signage: {
          material: material?.name || '',
          width: w || undefined,
          height: h || undefined,
          quantity: qty,
          needsInstallation: form.install,
          siteAddress: form.siteAddress.trim(),
        },
        attachments: files.map(({ name, data }) => ({ name, data })),
      });
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, name: form.name.trim(), phone: digits, city: form.city.trim() }));
      } catch (_) {}
      navigate(`/enquiry-sent/${res.data.enquiryNumber}`, { replace: true, state: { enquiry: res.data } });
    } catch (err) {
      setServerError(errorMessage(err, 'We could not send your enquiry. Please try again or contact us on WhatsApp.'));
    } finally {
      setBusy(false);
    }
  };

  const goToForm = () => document.getElementById('hoarding-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="hoarding-page">
      {/* Hero */}
      <section className="hoarding-hero" style={{ '--hoarding-hero-img': 'url(/images/hoarding/hero.jpg)' }}>
        <div className="container hoarding-hero-inner">
          <span className="eyebrow">{t('Hoarding & Signage')}</span>
          <h1>{t('Hoardings, flex & shop boards — printed and installed')}</h1>
          <p className="lead">{t('Any size, big or small. We print on our own machine and our team installs it at your site. Free site visit and measurement.')}</p>
          <div className="hoarding-hero-cta">
            <button type="button" className="btn btn-orange btn-lg" onClick={goToForm}>
              <Send size={18} /> {t('Get a free quote')}
            </button>
            {wa && (
              <a className="btn btn-whatsapp btn-lg" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => trackContact('whatsapp-hoarding')}>
                <WhatsAppIcon size={18} /> {t('WhatsApp us')}
              </a>
            )}
          </div>
          <ul className="hoarding-trust">
            <li><Printer size={18} aria-hidden="true" /> {t('Own printing machine')}</li>
            <li><Users size={18} aria-hidden="true" /> {t('Own installation team')}</li>
            <li><MapPin size={18} aria-hidden="true" /> {t('Free site visit')}</li>
            <li><ShieldCheck size={18} aria-hidden="true" /> {t('Pay after design approval')}</li>
          </ul>
        </div>
      </section>

      <div className="container page">
        {/* Materials */}
        <section className="hoarding-section" aria-labelledby="h-materials">
          <h2 id="h-materials" className="h2">{t('What we make')}</h2>
          {materials === null ? (
            <div className="hoarding-materials">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={210} radius="var(--radius-md)" />)}</div>
          ) : materials.length ? (
            <div className="hoarding-materials">
              {materials.map((m) => (
                <Link key={m._id} to={`/product/${m.slug}`} className="hoarding-material">
                  <img src={getProductImage(m)} alt="" loading="lazy" width="320" height="200" onError={handleImageError(m)} />
                  <span className="hoarding-material-body">
                    <strong>{t(m.name)}</strong>
                    <span className="text-sm muted">
                      {t('From')} {formatINR(m.sellingPrice)}
                      {m.priceUnit === 'SQFT' ? ` ${t('/ sq ft')}` : ''}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="muted">{t('Flex, star flex, vinyl, sunboard, ACP, glow sign and LED boards — tell us what you need.')}</p>
          )}
        </section>

        <div className="hoarding-layout">
          {/* Calculator */}
          <section className="card hoarding-calc" aria-labelledby="h-calc">
            <h2 id="h-calc" className="card-title row" style={{ gap: 8 }}>
              <Calculator size={18} aria-hidden="true" /> {t('Price estimate')}
            </h2>
            <div className="stack">
              <Field label="Material">
                <select className="select" value={calc.material} onChange={setC('material')} disabled={!materials?.length}>
                  {(materials || []).map((m) => (
                    <option key={m._id} value={m._id}>
                      {t(m.name)} — {formatINR(m.sellingPrice)}
                      {m.priceUnit === 'SQFT' ? ` ${t('/ sq ft')}` : ''}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="form-grid hoarding-size">
                <Field label="Width (ft)">
                  <input className="input" type="number" min="0" step="0.5" inputMode="decimal" value={calc.width} onChange={setC('width')} placeholder="10" />
                </Field>
                <Field label="Height (ft)">
                  <input className="input" type="number" min="0" step="0.5" inputMode="decimal" value={calc.height} onChange={setC('height')} placeholder="4" />
                </Field>
                <Field label="Boards">
                  <input className="input" type="number" min="1" inputMode="numeric" value={calc.quantity} onChange={setC('quantity')} />
                </Field>
              </div>
              <div className="hoarding-estimate" aria-live="polite">
                {estimate ? (
                  <>
                    <span className="text-sm muted">
                      {area} sq ft · {t('approx.')}
                    </span>
                    <strong>{formatINR(estimate)}</strong>
                  </>
                ) : (
                  <span className="text-sm muted">{t('Enter width and height to see an estimate.')}</span>
                )}
              </div>
              <p className="text-xs muted">{t('This is only an estimate for printing. Frame, fitting and installation depend on the site — we tell you the exact price after measurement.')}</p>
            </div>
          </section>

          {/* Enquiry form */}
          <form id="hoarding-form" ref={formRef} className="card hoarding-form" onSubmit={submit} noValidate>
            <h2 className="card-title">{t('Get a free quote')}</h2>
            <p className="text-sm muted">{t('Fill this in — we call or WhatsApp you, visit the site if needed, and share the design and price.')}</p>
            {serverError && (
              <div className="alert alert-danger" role="alert">
                {t(serverError)}
              </div>
            )}
            <div className="form-grid">
              <Field label="Your name" required error={errors.name}>
                <input className="input" autoComplete="name" value={form.name} onChange={set('name')} maxLength={80} />
              </Field>
              <Field label="Mobile number" required error={errors.phone}>
                <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} maxLength={16} placeholder="98765 43210" />
              </Field>
            </div>
            <div className="field">
              <span className="field-label" id="h-use">{t('What do you need?')}</span>
              <div className="chip-row chip-wrap" role="radiogroup" aria-labelledby="h-use">
                {USES.map((u) => (
                  <button key={u} type="button" role="radio" aria-checked={form.use === u} className={`chip ${form.use === u ? 'is-active' : ''}`} onClick={() => set('use')(form.use === u ? '' : u)}>
                    {t(u)}
                  </button>
                ))}
              </div>
            </div>
            {area > 0 && (
              <p className="hoarding-picked">
                <Ruler size={15} aria-hidden="true" /> {material ? t(material.name) : ''} · {w} × {h} ft × {qty} = {area} sq ft
              </p>
            )}
            <label className="check">
              <input type="checkbox" checked={form.install} onChange={set('install')} /> {t('Install it at my site')}
            </label>
            {form.install && (
              <Field label="Site address" error={errors.siteAddress} hint="Optional — area / road is enough, we confirm on call">
                <textarea className="textarea" rows={2} maxLength={300} value={form.siteAddress} onChange={set('siteAddress')} />
              </Field>
            )}
            {!more ? (
              <button type="button" className="btn btn-sm btn-ghost hoarding-more" onClick={() => setMore(true)}>
                <Plus size={15} /> {t('Add more details & photos (optional)')}
              </button>
            ) : (
            <>
            <Field label="City">
              <input className="input" autoComplete="address-level2" value={form.city} onChange={set('city')} maxLength={80} />
            </Field>
            <Field label="Anything else?" hint="Text on the board, colours, when you need it…">
              <textarea className="textarea" rows={2} maxLength={2000} value={form.message} onChange={set('message')} />
            </Field>
            <div className="field">
              <span className="field-label">{t('Photo of the site or your design (optional)')}</span>
              <button type="button" className="btn btn-sm" onClick={() => fileInput.current?.click()} disabled={files.length >= MAX_FILES}>
                <ImagePlus size={15} /> {t('Add photos')}
              </button>
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
              {errors.files && <span className="field-error">{errors.files}</span>}
              {files.length > 0 && (
                <ul className="thumb-grid">
                  {files.map((f, i) => (
                    <li key={f.key}>
                      <img src={f.data} alt={f.name} />
                      <button type="button" onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} aria-label={t('Remove photo')}>
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            </>
            )}
            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <Send size={18} />} {busy ? t('Sending…') : t('Send enquiry')}
            </button>
            <p className="text-xs muted">{t('No payment now. We reply within {hours} hours.', { hours: settings.enquiryResponseHours || 24 })}</p>
          </form>
        </div>

        {/* How it works */}
        <section className="hoarding-section" aria-labelledby="h-how">
          <h2 id="h-how" className="h2">{t('How it works')}</h2>
          <ol className="hoarding-steps">
            <li><span className="how-icon"><PhoneCall size={18} /></span><strong>{t('1. Enquiry')}</strong><span>{t('Send the form or WhatsApp us with the size and site.')}</span></li>
            <li><span className="how-icon"><Ruler size={18} /></span><strong>{t('2. Free site visit')}</strong><span>{t('For big or tricky sites our team measures on the spot.')}</span></li>
            <li><span className="how-icon"><Palette size={18} /></span><strong>{t('3. Design & price')}</strong><span>{t('We share the design and the final price. Pay an advance to start.')}</span></li>
            <li><span className="how-icon"><Hammer size={18} /></span><strong>{t('4. Print & install')}</strong><span>{t('Printed on our machine and installed by our team. Balance after installation.')}</span></li>
          </ol>
        </section>

        <section className="hoarding-cta-band">
          <div>
            <h2 className="h3">{t('Need a board quickly?')}</h2>
            <p className="muted">{t('Call or WhatsApp us — we usually reply within an hour during shop hours.')}</p>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {wa && (
              <a className="btn btn-whatsapp" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => trackContact('whatsapp-hoarding')}>
                <WhatsAppIcon size={16} /> WhatsApp
              </a>
            )}
            {settings.supportPhone && (
              <a className="btn" href={`tel:${settings.supportPhone.replace(/[^\d+]/g, '')}`} onClick={() => trackContact('call-hoarding')}>
                <PhoneCall size={16} /> {t('Call')}
              </a>
            )}
            <button type="button" className="btn btn-primary" onClick={goToForm}>
              <CheckCircle2 size={16} /> {t('Get a free quote')}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};

export default Hoarding;
