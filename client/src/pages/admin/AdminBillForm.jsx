import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Search, UserPlus, X, Copy, Info, History } from 'lucide-react';
import { PageHeader, Panel, useToast } from '../../components/admin/AdminUI';
import { Field, ErrorState, Skeleton } from '../../components/ui';
import { PartyFields, emptyParty } from '../../components/billing/BillingModals';
import adminService from '../../services/adminService';
import { createBill, updateBill, getBill, getParty, searchParties, searchBillProducts, draftFromEnquiry } from '../../services/billingService';
import { errorMessage } from '../../utils/format';
import { money as formatINR, computeBill, lineQuantity, LINE_TYPES, DEFAULT_UNIT, GST_RATES, PAY_METHODS, todayKey, dayKeyOf, stateCodeOf, r2 } from '../../utils/billing';
import { readDraft, writeDraft, clearDraft, savedAgo } from '../../utils/drafts';
import { useT } from '../../i18n';

let keySeq = 0;
const newLine = (type = 'PRODUCT', gstRate = 18, extra = {}) => ({
  key: `l${(keySeq += 1)}`,
  type,
  product: null,
  description: '',
  hsn: '',
  width: '',
  height: '',
  pieces: '1',
  quantity: '1',
  unit: DEFAULT_UNIT[type],
  rate: '',
  discount: '',
  gstRate: String(gstRate),
  ...extra,
});
const fromSaved = (l) => ({
  ...newLine(l.type),
  ...l,
  key: `l${(keySeq += 1)}`,
  width: l.width ?? '',
  height: l.height ?? '',
  pieces: l.pieces ?? '1',
  quantity: l.quantity != null ? String(l.quantity) : '1',
  rate: l.rate != null ? String(l.rate) : '',
  discount: l.discount ? String(l.discount) : '',
  gstRate: String(l.gstRate ?? 18),
  unit: l.unit || DEFAULT_UNIT[l.type || 'PRODUCT'],
});

/* ─── Customer picker ───────────────────────────────────── */
const PartyPicker = ({ onPick, onNew }) => {
  const { t } = useT();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () =>
        searchParties(q.trim())
          .then((r) => setResults(r.data || []))
          .catch(() => setResults([])),
      q ? 250 : 0
    );
    return () => clearTimeout(timer.current);
  }, [q]);
  return (
    <div className="bill-picker">
      <div className="input-group">
        <Search size={16} aria-hidden="true" />
        <input
          className="input"
          type="search"
          placeholder={t('Search saved customers by name, firm or mobile…')}
          aria-label={t('Search customers')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
      </div>
      {open && (
        <ul className="bill-picker-list" role="listbox">
          {results.map((p) => (
            <li key={p._id}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(p)}>
                <span>
                  <strong>{p.firmName || p.name}</strong>
                  <span className="text-xs muted">{[p.firmName && p.name, p.phone, p.gstin].filter(Boolean).join(' · ')}</span>
                </span>
                {p.balance > 0.5 && <span className="text-xs text-danger">{t('Due {amount}', { amount: formatINR(p.balance) })}</span>}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="bill-picker-new" onMouseDown={(e) => e.preventDefault()} onClick={() => onNew(q)}>
              <UserPlus size={16} /> {q ? t('New customer “{name}”', { name: q }) : t('New customer')}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
};

/* ─── Product picker for a line ─────────────────────────── */
const ProductSearch = ({ onPick }) => {
  const { t } = useT();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () =>
        searchBillProducts(q.trim())
          .then((r) => setResults(r.data || []))
          .catch(() => setResults([])),
      q ? 250 : 0
    );
    return () => clearTimeout(timer.current);
  }, [q, open]);
  return (
    <div className="bill-picker bill-product-picker">
      <div className="input-group">
        <Search size={15} aria-hidden="true" />
        <input
          className="input input-sm"
          type="search"
          placeholder={t('Pick from catalogue (optional)')}
          aria-label={t('Search products')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
      </div>
      {open && results.length > 0 && (
        <ul className="bill-picker-list" role="listbox">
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
                <span className="truncate">{p.name}</span>
                <span className="text-xs muted">
                  {formatINR(p.rate)}
                  {p.priceUnit === 'SQFT' ? '/sq.ft' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/* ─── One line of the bill ──────────────────────────────── */
const LineEditor = ({ line, index, gst, calc, onChange, onRemove, onDuplicate, canRemove }) => {
  const { t } = useT();
  const set = (k) => (e) => onChange({ ...line, [k]: e.target.value });
  const setType = (type) => onChange({ ...line, type, unit: DEFAULT_UNIT[type], ...(type === 'CHARGE' && !line.quantity ? { quantity: '1' } : {}) });
  const pick = (p) =>
    onChange({
      ...line,
      type: p.priceUnit === 'SQFT' ? 'SQFT' : line.type === 'CHARGE' ? 'PRODUCT' : line.type,
      unit: p.priceUnit === 'SQFT' ? 'sq.ft' : line.unit === 'job' ? 'pcs' : line.unit,
      product: p._id,
      description: p.name,
      rate: String(p.rate ?? ''),
      hsn: p.hsn || line.hsn,
      gstRate: p.gstRate ? String(p.gstRate) : line.gstRate,
    });
  const qty = lineQuantity(line);

  return (
    <div className="bill-line">
      <div className="bill-line-head">
        <span className="bill-line-no">{index + 1}</span>
        <div className="bill-seg" role="radiogroup" aria-label={t('Line type')}>
          {LINE_TYPES.map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={line.type === v} className={line.type === v ? 'is-on' : ''} onClick={() => setType(v)}>
              {t(label)}
            </button>
          ))}
        </div>
        <div className="bill-line-actions">
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onDuplicate} aria-label={t('Copy line')} title={t('Copy line')}>
            <Copy size={16} />
          </button>
          {canRemove && (
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onRemove} aria-label={t('Remove line')} title={t('Remove line')}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>

      {line.type !== 'CHARGE' && <ProductSearch onPick={pick} />}

      <div className="bill-line-grid">
        <Field label={line.type === 'CHARGE' ? 'Charge for' : 'Description'} className="bill-span-all">
          <input
            className="input"
            value={line.description}
            onChange={set('description')}
            maxLength={300}
            placeholder={line.type === 'SQFT' ? t('e.g. Star flex hoarding with frame') : line.type === 'CHARGE' ? t('e.g. Fitting, transport, design') : t('e.g. Photo mug with name')}
          />
        </Field>
        {line.type === 'SQFT' ? (
          <>
            <Field label="Width (ft)">
              <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={line.width} onChange={set('width')} />
            </Field>
            <Field label="Height (ft)">
              <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={line.height} onChange={set('height')} />
            </Field>
            <Field label="Pieces">
              <input className="input" type="number" inputMode="numeric" min="1" value={line.pieces} onChange={set('pieces')} />
            </Field>
            <Field label="Rate per sq.ft (₹)">
              <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={line.rate} onChange={set('rate')} />
            </Field>
          </>
        ) : (
          <>
            <Field label="Quantity">
              <input className="input" type="number" inputMode="decimal" step="any" min="0" value={line.quantity} onChange={set('quantity')} />
            </Field>
            <Field label="Unit">
              <input className="input" value={line.unit} onChange={set('unit')} maxLength={12} list="bill-units" />
            </Field>
            <Field label="Rate (₹)">
              <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={line.rate} onChange={set('rate')} />
            </Field>
          </>
        )}
        <Field label="Discount (₹)">
          <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={line.discount} onChange={set('discount')} placeholder="0" />
        </Field>
        {gst && (
          <Field label="GST %">
            <select className="select" value={line.gstRate} onChange={set('gstRate')}>
              {GST_RATES.map((r) => (
                <option key={r} value={String(r)}>
                  {r}%
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="HSN / SAC" hint={gst ? undefined : 'Optional'}>
          <input className="input" value={line.hsn} onChange={set('hsn')} maxLength={12} inputMode="numeric" />
        </Field>
      </div>
      <p className="bill-line-total">
        {line.type === 'SQFT' && qty > 0 && <span className="muted">{t('{qty} sq.ft', { qty: r2(qty) })} · </span>}
        {t('Line total')}: <strong>{formatINR(calc?.total || 0)}</strong>
        {gst && calc?.total > calc?.taxableValue && <span className="muted"> ({t('incl. GST {amount}', { amount: formatINR(r2(calc.total - calc.taxableValue)) })})</span>}
      </p>
    </div>
  );
};

/* ─── The form ──────────────────────────────────────────── */
const AdminBillForm = () => {
  const { id } = useParams();
  const editing = Boolean(id);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useT();
  const [toast, toastNode] = useToast();

  const [settings, setSettings] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [bill, setBill] = useState(null); // when editing
  const [party, setParty] = useState(null);
  const [newParty, setNewParty] = useState(null);
  const [gst, setGst] = useState(false);
  const [priceMode, setPriceMode] = useState('EXCLUSIVE');
  const [billDate, setBillDate] = useState(todayKey());
  const [dueDate, setDueDate] = useState('');
  const [lines, setLines] = useState([]);
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('');
  const [payNow, setPayNow] = useState({ on: false, amount: '', method: 'CASH', reference: '', full: true });
  const [enquiry, setEnquiry] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showMore, setShowMore] = useState(false);
  // Unsaved work is kept in this browser (power cut, closed tab, phone restart).
  const draftKey = editing ? `bill-edit:${id}` : 'bill-new';
  const [loaded, setLoaded] = useState(false);
  const [pendingDraft, setPendingDraft] = useState(null);
  const [draftSavedAt, setDraftSavedAt] = useState(null);
  const baselineRef = useRef('');
  const latestRef = useRef(null);
  const doneRef = useRef(false);

  const sellerGstin = settings?.gstin || '';
  const defaultRate = settings?.billing?.defaultGstRate ?? 18;
  const sellerStateCode = stateCodeOf(settings?.stateName || settings?.businessAddress?.state) || settings?.stateCode || '';

  useEffect(() => {
    const load = async () => {
      try {
        const s = (await adminService.getAdminSettings()).data || {};
        setSettings(s);
        const rate = s.billing?.defaultGstRate ?? 18;
        if (editing) {
          const b = (await getBill(id)).data;
          if (b.status === 'CANCELLED') throw new Error(t('A cancelled bill cannot be changed.'));
          setBill(b);
          setParty((await getParty(b.party)).data);
          setGst(b.gst);
          setPriceMode(b.priceMode);
          setBillDate(dayKeyOf(b.billDate));
          setDueDate(b.dueDate ? dayKeyOf(b.dueDate) : '');
          setLines(b.items.map(fromSaved));
          setNotes(b.notes || '');
          setTerms(b.terms || '');
          setLoaded(true);
          return;
        }
        setGst(Boolean(s.gstin));
        setTerms(s.billing?.terms ?? '');
        const enq = params.get('enquiry');
        const pid = params.get('party');
        if (enq) {
          const d = (await draftFromEnquiry(enq)).data;
          setEnquiry(d);
          if (d.parties?.length) setParty(d.parties[0]);
          else setNewParty({ ...emptyParty(), ...d.newParty, state: 'Madhya Pradesh' });
          setLines(d.items.length ? d.items.map((l) => fromSaved({ ...l, gstRate: l.gstRate ?? rate })) : [newLine('PRODUCT', rate)]);
        } else {
          if (pid) setParty((await getParty(pid)).data);
          setLines([newLine(params.get('type') === 'sqft' ? 'SQFT' : 'PRODUCT', rate)]);
        }
        setLoaded(true);
      } catch (err) {
        setLoadError(errorMessage(err, err.message || 'Could not open the bill form.'));
      }
    };
    load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const partyState = party ? party.state : newParty?.state;
  const partyCode = party?.stateCode || stateCodeOf(partyState);
  const interState = Boolean(gst && partyCode && sellerStateCode && partyCode !== sellerStateCode);
  const totals = useMemo(() => computeBill(lines, { gst, priceMode, interState }), [lines, gst, priceMode, interState]);

  useEffect(() => {
    if (payNow.full) setPayNow((p) => ({ ...p, amount: totals.grandTotal ? String(totals.grandTotal) : '' }));
  }, [totals.grandTotal, payNow.full]);

  /* ─── Draft: autosave, restore, warn before leaving ─── */
  const snapshot = () => ({
    party: party ? { _id: party._id, name: party.name, firmName: party.firmName, phone: party.phone, gstin: party.gstin, state: party.state, stateCode: party.stateCode, balance: party.balance } : null,
    newParty,
    gst,
    priceMode,
    billDate,
    dueDate,
    lines: lines.map(({ key, ...l }) => l), // eslint-disable-line no-unused-vars
    notes,
    terms,
    payNow: payNow.full ? { ...payNow, amount: '' } : payNow, // the full amount follows the total
    enquiry,
    showMore,
  });
  const snapText = loaded ? JSON.stringify(snapshot()) : '';
  const dirty = loaded && snapText !== baselineRef.current;

  // Right after the form loads: remember its starting point and look for a saved draft.
  useEffect(() => {
    if (!loaded) return;
    baselineRef.current = JSON.stringify(snapshot());
    const d = readDraft(draftKey);
    if (d?.form && JSON.stringify(d.form) !== baselineRef.current) setPendingDraft(d);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save a moment after each change (paused while the "restore?" question is open).
  useEffect(() => {
    if (!loaded || pendingDraft || doneRef.current) return undefined;
    const save = () => {
      if (doneRef.current) return;
      if (snapText === baselineRef.current) {
        clearDraft(draftKey);
        setDraftSavedAt(null);
        return;
      }
      const name = party ? party.firmName || party.name : newParty?.firmName || newParty?.name || '';
      setDraftSavedAt(writeDraft(draftKey, { form: JSON.parse(snapText), label: { name, lines: lines.length, total: totals.grandTotal }, billUpdatedAt: bill?.updatedAt || null }));
    };
    latestRef.current = save;
    const timer = setTimeout(save, 700);
    return () => clearTimeout(timer);
  }, [snapText, loaded, pendingDraft]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phone locked / app switched / tab closed: save straight away; ask before closing.
  useEffect(() => {
    const flush = () => latestRef.current?.();
    const onHide = () => document.visibilityState === 'hidden' && flush();
    const onUnload = (e) => {
      flush();
      if (dirty && !doneRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty]);

  const restoreDraft = () => {
    const f = pendingDraft.form;
    setParty(f.party);
    setNewParty(f.newParty);
    if (!editing) setGst(Boolean(f.gst));
    setPriceMode(f.priceMode || 'EXCLUSIVE');
    setBillDate(f.billDate || todayKey());
    setDueDate(f.dueDate || '');
    setLines((f.lines?.length ? f.lines : [newLine('PRODUCT', defaultRate)]).map((l) => ({ ...newLine(l.type), ...l, key: `l${(keySeq += 1)}` })));
    setNotes(f.notes || '');
    setTerms(f.terms ?? '');
    if (f.payNow) setPayNow(f.payNow);
    if (!editing) setEnquiry(f.enquiry || null);
    setShowMore(Boolean(f.showMore));
    setPendingDraft(null);
    toast('Unsaved bill restored');
  };
  const discardDraft = () => {
    clearDraft(draftKey);
    setPendingDraft(null);
  };

  if (loadError) return <ErrorState message={loadError} onRetry={() => window.location.reload()} />;
  if (!settings || !lines.length) return <Skeleton height={480} radius="var(--radius-md)" />;

  const updateLine = (i, l) => setLines((ls) => ls.map((x, j) => (j === i ? l : x)));
  const removeLine = (i) => setLines((ls) => ls.filter((_, j) => j !== i));
  const duplicateLine = (i) => setLines((ls) => [...ls.slice(0, i + 1), { ...ls[i], key: `l${(keySeq += 1)}` }, ...ls.slice(i + 1)]);
  const addLine = (type) => setLines((ls) => [...ls, newLine(type, defaultRate)]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!party && !newParty) return setError(t('Choose the customer for this bill.'));
    if (newParty && newParty.name.trim().length < 2) return setError(t('Enter the customer name.'));
    const bad = lines.findIndex((l) => !l.description.trim());
    if (bad >= 0) return setError(t('Line {n}: enter what this line is for.', { n: bad + 1 }));
    if (!(totals.grandTotal > 0)) return setError(t('The bill total must be more than ₹0.'));

    const body = {
      ...(party ? { party: party._id } : { newParty }),
      gst,
      priceMode,
      billDate,
      dueDate: dueDate || null,
      notes,
      terms,
      items: lines.map(({ key, ...l }) => ({
        ...l,
        quantity: l.type === 'SQFT' ? undefined : l.quantity,
        width: l.type === 'SQFT' ? l.width : undefined,
        height: l.type === 'SQFT' ? l.height : undefined,
        pieces: l.type === 'SQFT' ? l.pieces : undefined,
        gstRate: gst ? Number(l.gstRate) : 0,
      })),
    };
    if (!editing) {
      if (enquiry) body.enquiryNumber = enquiry.enquiryNumber;
      if (payNow.on && Number(payNow.amount) > 0) body.payNow = { amount: Number(payNow.amount), method: payNow.method, reference: payNow.reference };
    } else {
      delete body.gst;
    }
    setBusy(true);
    try {
      const res = editing ? await updateBill(id, body) : await createBill(body);
      doneRef.current = true;
      clearDraft(draftKey);
      navigate(`/admin/bills/${res.data._id}${editing ? '' : '?created=1'}`);
    } catch (err) {
      setError(errorMessage(err));
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const activeBills = (enquiry?.existingBills || []).filter((b) => b.status === 'ISSUED');

  return (
    <form onSubmit={submit} noValidate className="bill-form">
      <PageHeader
        title={editing ? `Edit ${bill?.billNumber || 'bill'}` : 'New bill'}
        back={editing ? { to: `/admin/bills/${id}`, label: 'Back to bill' } : { to: '/admin/bills', label: 'Bills' }}
      />
      {pendingDraft && (
        <div className="bill-note is-warning draft-note" role="alert">
          <History size={18} aria-hidden="true" />
          <div>
            <strong>{editing ? t('Unsaved changes to this bill were found') : t('An unsaved bill was found')}</strong>
            <span>
              {[pendingDraft.label?.name, pendingDraft.label?.lines ? (pendingDraft.label.lines === 1 ? t('1 line') : t('{count} lines', { count: pendingDraft.label.lines })) : '', pendingDraft.label?.total ? formatINR(pendingDraft.label.total) : '', pendingDraft.form?.enquiry?.enquiryNumber, t('saved {when}', { when: savedAgo(pendingDraft.savedAt, t) })]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {editing && pendingDraft.billUpdatedAt && bill?.updatedAt && pendingDraft.billUpdatedAt !== bill.updatedAt && (
              <span className="text-danger">{t('This bill was changed after the draft was saved. Check before saving.')}</span>
            )}
            <div className="draft-note-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={restoreDraft}>
                {t('Restore it')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={discardDraft}>
                {t('Discard')}
              </button>
            </div>
          </div>
        </div>
      )}
      {draftSavedAt && !pendingDraft && (
        <p className="draft-saved text-xs muted" aria-live="polite">
          {t('Draft saved on this device · {time}', { time: new Date(draftSavedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) })}
        </p>
      )}
      <datalist id="bill-units">
        {['pcs', 'sq.ft', 'job', 'set', 'box', 'kg', 'm', 'ft', 'hrs', 'days'].map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>

      {enquiry && (
        <div className="bill-note">
          <Info size={18} aria-hidden="true" />
          <div>
            <strong>{t('From order {number}', { number: enquiry.enquiryNumber })}</strong>
            <span>
              {enquiry.quotedAmount != null && t('Quoted {amount}', { amount: formatINR(enquiry.quotedAmount) })}
              {enquiry.amountPaid > 0 && ` · ${t('{amount} already received — it will be added to this bill automatically.', { amount: formatINR(enquiry.amountPaid) })}`}
            </span>
            {activeBills.length > 0 && <span className="text-danger">{t('This order already has bill {number}.', { number: activeBills.map((b) => b.billNumber).join(', ') })}</span>}
          </div>
        </div>
      )}

      <div className="bill-form-grid">
        <div className="stack">
          <Panel title="Customer">
            {party ? (
              <div className="bill-party-card">
                <div>
                  <strong>{party.firmName || party.name}</strong>
                  <span className="text-sm muted">{[party.firmName && party.name, party.phone, party.gstin, party.state].filter(Boolean).join(' · ')}</span>
                  {party.balance > 0.5 && <span className="text-sm text-danger">{t('Already due: {amount}', { amount: formatINR(party.balance) })}</span>}
                </div>
                <button type="button" className="btn btn-sm" onClick={() => setParty(null)}>
                  {t('Change')}
                </button>
              </div>
            ) : newParty ? (
              <div className="stack">
                <PartyFields value={newParty} onChange={setNewParty} more={showMore} />
                <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                  {!showMore && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowMore(true)}>
                      <Plus size={15} /> {t('Address, state & email')}
                    </button>
                  )}
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNewParty(null)}>
                    <X size={15} /> {t('Pick a saved customer instead')}
                  </button>
                </div>
                <p className="text-xs muted">{t('The customer is saved automatically, so their next bill and account statement are one tap away.')}</p>
              </div>
            ) : (
              <PartyPicker onPick={(p) => setParty(p)} onNew={(name) => setNewParty({ ...emptyParty(), name: /^\d+$/.test(name.replace(/\s/g, '')) ? '' : name, phone: /^\d+$/.test(name.replace(/\s/g, '')) ? name : '' })} />
            )}
          </Panel>

          <Panel title="Bill type">
            <div className="stack">
              <div className="bill-seg bill-seg-lg" role="radiogroup" aria-label={t('Bill type')}>
                <button type="button" role="radio" aria-checked={gst} className={gst ? 'is-on' : ''} disabled={editing || !sellerGstin} onClick={() => setGst(true)}>
                  {t('With GST')}
                </button>
                <button type="button" role="radio" aria-checked={!gst} className={!gst ? 'is-on' : ''} disabled={editing} onClick={() => setGst(false)}>
                  {t('Without GST')}
                </button>
              </div>
              {!sellerGstin && (
                <p className="text-xs muted">
                  {t('GST bills need your GSTIN.')} <Link to="/admin/settings">{t('Add it in Settings')}</Link>
                </p>
              )}
              {editing && <p className="text-xs muted">{t('To switch between GST and non-GST, cancel this bill and make a new one.')}</p>}
              {gst && (
                <>
                  <div className="bill-seg" role="radiogroup" aria-label={t('Rates')}>
                    <button type="button" role="radio" aria-checked={priceMode === 'EXCLUSIVE'} className={priceMode === 'EXCLUSIVE' ? 'is-on' : ''} onClick={() => setPriceMode('EXCLUSIVE')}>
                      {t('GST extra')}
                    </button>
                    <button type="button" role="radio" aria-checked={priceMode === 'INCLUSIVE'} className={priceMode === 'INCLUSIVE' ? 'is-on' : ''} onClick={() => setPriceMode('INCLUSIVE')}>
                      {t('Rates include GST')}
                    </button>
                  </div>
                  <p className="text-xs muted">{interState ? t('Customer is in another state: IGST') : t('Same state: CGST + SGST')}</p>
                </>
              )}
              <div className="form-grid">
                <Field label="Bill date">
                  <input className="input" type="date" value={billDate} max={todayKey()} onChange={(e) => setBillDate(e.target.value)} />
                </Field>
                <Field label="Due date" hint="Optional">
                  <input className="input" type="date" value={dueDate} min={billDate} onChange={(e) => setDueDate(e.target.value)} />
                </Field>
              </div>
            </div>
          </Panel>

          <Panel title="Items">
            <div className="stack">
              {lines.map((l, i) => (
                <LineEditor
                  key={l.key}
                  line={l}
                  index={i}
                  gst={gst}
                  calc={totals.items[i]}
                  onChange={(x) => updateLine(i, x)}
                  onRemove={() => removeLine(i)}
                  onDuplicate={() => duplicateLine(i)}
                  canRemove={lines.length > 1}
                />
              ))}
              <div className="bill-add-lines">
                <button type="button" className="btn btn-sm" onClick={() => addLine('PRODUCT')}>
                  <Plus size={15} /> {t('Product')}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => addLine('SQFT')}>
                  <Plus size={15} /> {t('Board (sq.ft)')}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => addLine('CHARGE')}>
                  <Plus size={15} /> {t('Fitting / transport / other')}
                </button>
              </div>
            </div>
          </Panel>

          <Panel title="Notes & terms">
            <div className="form-grid">
              <Field label="Note on the bill" hint="Optional, e.g. delivery date or design details" className="span-2">
                <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
              </Field>
              <Field label="Terms" hint="Default comes from Settings → Bills" className="span-2">
                <textarea className="textarea" rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} maxLength={1500} />
              </Field>
            </div>
          </Panel>
        </div>

        <aside className="bill-form-side stack">
          <Panel title="Total">
            <dl className="bill-calc">
              {gst ? (
                <>
                  <div>
                    <dt>{t('Taxable value')}</dt>
                    <dd>{formatINR(totals.taxableValue)}</dd>
                  </div>
                  {interState ? (
                    <div>
                      <dt>IGST</dt>
                      <dd>{formatINR(totals.igst)}</dd>
                    </div>
                  ) : (
                    <>
                      <div>
                        <dt>CGST</dt>
                        <dd>{formatINR(totals.cgst)}</dd>
                      </div>
                      <div>
                        <dt>SGST</dt>
                        <dd>{formatINR(totals.sgst)}</dd>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <div>
                  <dt>{t('Subtotal')}</dt>
                  <dd>{formatINR(totals.subtotal)}</dd>
                </div>
              )}
              {totals.roundOff ? (
                <div>
                  <dt>{t('Round off')}</dt>
                  <dd>{formatINR(totals.roundOff)}</dd>
                </div>
              ) : null}
              <div className="bill-calc-grand">
                <dt>{t('Bill total')}</dt>
                <dd>{formatINR(totals.grandTotal)}</dd>
              </div>
            </dl>

            {!editing && (
              <div className="bill-paynow">
                <label className="bill-check">
                  <input type="checkbox" checked={payNow.on} onChange={(e) => setPayNow({ ...payNow, on: e.target.checked })} />
                  <span>{t('Payment received now')}</span>
                </label>
                {payNow.on && (
                  <div className="stack">
                    <div className="bill-chips" role="radiogroup" aria-label={t('Paid by')}>
                      {PAY_METHODS.filter(([m]) => ['CASH', 'UPI', 'BANK', 'CARD', 'CHEQUE'].includes(m)).map(([m, label]) => (
                        <button key={m} type="button" role="radio" aria-checked={payNow.method === m} className={`bill-chip ${payNow.method === m ? 'is-on' : ''}`} onClick={() => setPayNow({ ...payNow, method: m })}>
                          {t(label)}
                        </button>
                      ))}
                    </div>
                    <Field label="Amount received (₹)" hint={Number(payNow.amount) < totals.grandTotal ? t('Balance {amount} stays due', { amount: formatINR(r2(totals.grandTotal - (Number(payNow.amount) || 0))) }) : undefined}>
                      <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={payNow.amount} onChange={(e) => setPayNow({ ...payNow, amount: e.target.value, full: false })} />
                    </Field>
                    {payNow.method !== 'CASH' && (
                      <Field label="Reference" hint="UPI ref. / cheque no. (optional)">
                        <input className="input" value={payNow.reference} onChange={(e) => setPayNow({ ...payNow, reference: e.target.value })} maxLength={120} />
                      </Field>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && (
              <p className="field-error" role="alert" style={{ marginTop: 'var(--space-3)' }}>
                {error}
              </p>
            )}
            <div className="bill-submit">
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {busy && <span className="spinner" aria-hidden="true" />} {editing ? t('Save changes') : payNow.on ? t('Save bill & payment') : t('Save bill')}
              </button>
            </div>
          </Panel>
        </aside>
      </div>

      <div className="bill-mobile-bar">
        <div>
          <span className="text-xs muted">{t('Bill total')}</span>
          <strong>{formatINR(totals.grandTotal)}</strong>
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />} {editing ? t('Save changes') : t('Save bill')}
        </button>
      </div>
      {toastNode}
    </form>
  );
};

export default AdminBillForm;
