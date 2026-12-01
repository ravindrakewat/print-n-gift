import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Send, ShieldCheck, Clock } from 'lucide-react';
import { Modal, Field } from '../ui';
import { WhatsAppIcon } from '../common/WhatsAppButton';
import { useAuth } from '../../context/AuthContext';
import { useStoreSettings } from '../../hooks/useStoreSettings';
import { createEnquiry } from '../../services/enquiryService';
import { errorMessage } from '../../utils/format';
import { whatsappLink } from '../../utils/enquiry';
import { trackContact } from '../../utils/tracking';
import { t } from '../../i18n';

/**
 * "Get a quote" in two fields: name and mobile. Built for visitors arriving from ads, who
 * should be able to reach the team in seconds. Opened from anywhere with useQuickEnquiry().
 */
const QuickEnquiryContext = createContext({ open: () => {} });
export const useQuickEnquiry = () => useContext(QuickEnquiryContext);

const DRAFT_KEY = 'printngift_enquiry_contact';

/** One-tap answers to "What do you need?" — faster than typing on a phone. */
export const QUICK_TOPICS = [
  ['hoarding', 'Hoarding / Flex / Board'],
  ['nameplate', 'Name plate'],
  ['gift', 'Personalised gift'],
  ['corporate', 'Corporate / bulk order'],
  ['other', 'Something else'],
];
const readDraft = () => {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};

const QuickEnquiryDialog = ({ context, onClose }) => {
  const { user } = useAuth();
  const settings = useStoreSettings();
  const draft = useMemo(readDraft, []);
  const [name, setName] = useState(draft.name || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || '');
  const [phone, setPhone] = useState(draft.phone || user?.phone || '');
  const [note, setNote] = useState('');
  const [topic, setTopic] = useState(() => QUICK_TOPICS.find(([k]) => k === context?.topicKey)?.[1] || '');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const submitting = useRef(false);

  const product = context?.product;
  const quantity = context?.quantity || 1;
  const hours = settings.enquiryResponseHours || 24;

  const submit = async (e) => {
    e.preventDefault();
    if (submitting.current) return;
    const digits = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    const errs = {};
    if (name.trim().length < 2) errs.name = 'Please enter your name.';
    if (!/^[6-9]\d{9}$/.test(digits)) errs.phone = 'Enter a valid 10-digit mobile number.';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    submitting.current = true;
    setBusy(true);
    setServerError('');
    try {
      const res = await createEnquiry({
        name: name.trim(),
        phone: digits,
        email: user?.email || '',
        preferredContact: 'WHATSAPP',
        source: 'QUICK',
        message: [context?.topic, topic, note.trim()].filter(Boolean).join(' — '),
        items: product ? [{ productId: product._id, quantity, customization: note.trim() }] : [],
      });
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, name: name.trim(), phone: digits }));
      } catch (_) {}
      setDone(res.data);
    } catch (err) {
      setServerError(errorMessage(err, 'Could not send right now. Please try WhatsApp instead.'));
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  };

  const wa = whatsappLink(
    settings.whatsappNumber,
    done
      ? t('Hi Print-N-Gift! My enquiry number is {number}.', { number: done.enquiryNumber })
      : product
        ? t('Hi Print-N-Gift! I’d like a quote for “{name}” (qty {qty}).', { name: product.name, qty: quantity })
        : topic
          ? t('Hi Print-N-Gift! I’d like a quote for: {topic}', { topic: t(topic) })
          : t("Hi Print-N-Gift! I'd like a quote for a custom order.")
  );

  if (done) {
    return (
      <div className="quick-done">
        <span className="success-icon" aria-hidden="true">
          <CheckCircle2 size={40} />
        </span>
        <h3>{t('Thank you, {name}!', { name: done.name.split(' ')[0] })}</h3>
        <p>{t('We’ll contact you on {phone} within {hours} hours with a design and price.', { phone: done.phone, hours })}</p>
        <p className="order-ref">
          {t('Enquiry number')} <strong>{done.enquiryNumber}</strong>
        </p>
        <div className="quick-actions">
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp btn-block" onClick={() => trackContact('whatsapp')}>
              <WhatsAppIcon size={18} /> {t("Chat now on WhatsApp")}
            </a>
          )}
          <button type="button" className="btn btn-block" onClick={onClose}>
            {t("Continue browsing")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="quick-form">
      {product && (
        <p className="quick-product">
          <strong>{product.name}</strong>
          <span className="muted"> · {t('Qty')} {quantity}</span>
        </p>
      )}
      {serverError && (
        <p className="alert alert-danger" role="alert">
          {serverError}
        </p>
      )}
      <Field label={t("Your name")} required error={errors.name}>
        <input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </Field>
      <Field label={t("Mobile / WhatsApp number")} required error={errors.phone}>
        <input className="input" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={16} />
      </Field>
      {!product && (
        <div className="field">
          <span className="field-label" id="quick-topic">{t('What do you need?')}</span>
          <div className="chip-row chip-wrap" role="radiogroup" aria-labelledby="quick-topic">
            {QUICK_TOPICS.map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={topic === label} className={`chip ${topic === label ? 'is-active' : ''}`} onClick={() => setTopic(topic === label ? '' : label)}>
                {t(label)}
              </button>
            ))}
          </div>
        </div>
      )}
      <Field label={product ? 'Name or text to print' : 'Details (optional)'} hint={t("Optional — you can share details with us later")}>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t(product ? 'e.g. Sharma Family, House No. 21' : 'e.g. 10×4 ft shop board, 50 keychains…')} />
      </Field>
      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Send size={18} />}
        {busy ? t('Sending…') : t('Get my free quote')}
      </button>
      <ul className="quick-trust">
        <li>
          <Clock size={14} aria-hidden="true" /> {t('Reply in {hours} hours', { hours })}
        </li>
        <li>
          <ShieldCheck size={14} aria-hidden="true" /> {t("No payment now")}
        </li>
      </ul>
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp btn-block" onClick={() => trackContact('whatsapp')}>
          <WhatsAppIcon size={18} /> {t("Or chat on WhatsApp")}
        </a>
      )}
      <p className="text-xs muted" style={{ textAlign: 'center' }}>
        {t('Want to add photos and full details?')} <Link to={product ? `/enquiry?product=${product.slug}&qty=${quantity}` : '/enquiry'} className="link" onClick={onClose}>{t("Use the detailed form")}</Link>
      </p>
    </form>
  );
};

export const QuickEnquiryProvider = ({ children }) => {
  const [state, setState] = useState(null);
  const open = useCallback((context = {}) => setState({ ...context, key: Date.now() }), []);
  const close = useCallback(() => {
    setState(null);
    if (window.location.hash === '#get-quote') window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);
  const value = useMemo(() => ({ open }), [open]);

  // Ad links can open the dialog straight away: add #get-quote, ?quote=1, or ?quote=<topic>
  // (hoarding, nameplate, gift, corporate) to any page URL.
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const q = params.get('quote');
    if (!q) return;
    open({ topicKey: q });
    params.delete('quote');
    const rest = params.toString();
    navigate({ pathname: location.pathname, search: rest ? `?${rest}` : '', hash: location.hash }, { replace: true });
  }, [location.search, location.pathname, location.hash, open, navigate]);

  useEffect(() => {
    const check = () => window.location.hash === '#get-quote' && open({});
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, [open]);

  return (
    <QuickEnquiryContext.Provider value={value}>
      {children}
      <Modal open={Boolean(state)} onClose={close} title={state?.title || 'Get a free quote'}>
        {state && <QuickEnquiryDialog key={state.key} context={state} onClose={close} />}
      </Modal>
    </QuickEnquiryContext.Provider>
  );
};
