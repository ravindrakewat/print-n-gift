import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Check, MapPin, Ruler, Save, Trash2, Truck, CalendarDays, Users } from 'lucide-react';
import { Panel } from './AdminUI';
import { WhatsAppIcon } from '../common/WhatsAppButton';
import { Field } from '../ui';
import { useT } from '../../i18n';
import { adminUpdateWork, adminAddWorkPhoto, adminRemoveWorkPhoto } from '../../services/enquiryService';
import { compressImage } from '../../utils/enquiry';
import { errorMessage } from '../../utils/format';
import { STAGES, INSTALL, TIME_SLOTS, ymd, hasSignage, jobCardText, teamWhatsappLink } from '../../utils/jobs';

const sizeForm = (e) => ({
  material: e.signage?.material || '',
  width: e.signage?.width ?? '',
  height: e.signage?.height ?? '',
  quantity: e.signage?.quantity ?? 1,
  siteAddress: e.signage?.siteAddress || '',
  mapLink: e.signage?.mapLink || '',
});
const installForm = (e) => ({
  teamId: e.work?.teamId || '',
  date: ymd(e.work?.installDate),
  time: e.work?.installTime || '',
  note: e.work?.installNote || '',
  siteVisitDate: ymd(e.work?.siteVisitDate),
});

/**
 * Printing stage, hoarding size / site and installation for one order. Every change is saved
 * straight away and customer-facing steps appear in the order's activity.
 */
const WorkPanel = ({ enquiry: e, onChange, toast }) => {
  const { t } = useT();
  const [busy, setBusy] = useState('');
  const [size, setSize] = useState(() => sizeForm(e));
  const [ins, setIns] = useState(() => installForm(e));
  const [showSize, setShowSize] = useState(hasSignage(e));
  const fileRef = useRef(null);

  useEffect(() => {
    setSize(sizeForm(e));
    setIns(installForm(e));
  }, [e]);

  const run = async (key, fn, success) => {
    setBusy(key);
    try {
      const res = await fn();
      onChange(res.data);
      if (success) toast(success);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  };
  const save = (key, body, success = 'Saved') => run(key, () => adminUpdateWork(e.enquiryNumber, body), success);

  const work = e.work || {};
  const stage = work.stage || 'NOT_STARTED';
  const installStatus = work.installStatus || 'NOT_NEEDED';
  const needsInstall = installStatus !== 'NOT_NEEDED';
  const teams = e.teams || [];
  const sqft = Number(size.width) > 0 && Number(size.height) > 0 ? Math.round(Number(size.width) * Number(size.height) * (Number(size.quantity) || 1) * 100) / 100 : null;
  const team = teams.find((x) => String(x._id) === String(work.teamId));
  const leaderPhone = team?.leaderPhone || work.teamPhone;
  const card = teamWhatsappLink(leaderPhone, jobCardText({ ...e, balanceDue: e.quotedAmount != null ? Math.max(0, e.quotedAmount - (e.amountPaid || 0)) : 0 }, t));

  const addPhotos = async (files) => {
    let added = 0;
    for (const file of [...files].slice(0, 8)) {
      setBusy('photo');
      try {
        // eslint-disable-next-line no-await-in-loop
        const img = await compressImage(file);
        // eslint-disable-next-line no-await-in-loop
        const res = await adminAddWorkPhoto(e.enquiryNumber, { data: img.data, name: img.name });
        onChange(res.data);
        added += 1;
      } catch (err) {
        toast(errorMessage(err, 'Could not add the photo.'), 'error');
        break;
      } finally {
        setBusy('');
      }
    }
    if (added) toast('Photos added');
  };

  return (
    <Panel title="Printing & installation">
      <div className="stack">
        {/* Printing stage */}
        <div>
          <p className="field-label">{t('Printing stage')}</p>
          <div className="chip-row chip-wrap" role="group" aria-label={t('Printing stage')}>
            {STAGES.map(([value, label]) => (
              <button key={value} type="button" className="chip" aria-pressed={stage === value} disabled={busy === 'stage'} onClick={() => stage !== value && save('stage', { stage: value }, t('Stage: {stage}', { stage: t(label) }))}>
                {stage === value && <Check size={13} aria-hidden="true" />} {t(label)}
              </button>
            ))}
          </div>
        </div>

        {/* Size & site */}
        {showSize ? (
          <form
            className="work-box"
            onSubmit={(ev) => {
              ev.preventDefault();
              save('size', { signage: { ...size, quantity: Number(size.quantity) || 1 } }, 'Size and site saved');
            }}
          >
            <p className="work-box-title">
              <Ruler size={15} aria-hidden="true" /> {t('Hoarding size & site')}
            </p>
            <div className="form-grid work-size-grid">
              <Field label="Material">
                <input className="input" value={size.material} onChange={(ev) => setSize((s) => ({ ...s, material: ev.target.value }))} placeholder={t('e.g. Star flex with frame')} maxLength={80} />
              </Field>
              <Field label="Width (ft)">
                <input className="input" type="number" min="0" step="0.5" inputMode="decimal" value={size.width} onChange={(ev) => setSize((s) => ({ ...s, width: ev.target.value }))} />
              </Field>
              <Field label="Height (ft)">
                <input className="input" type="number" min="0" step="0.5" inputMode="decimal" value={size.height} onChange={(ev) => setSize((s) => ({ ...s, height: ev.target.value }))} />
              </Field>
              <Field label="Boards">
                <input className="input" type="number" min="1" inputMode="numeric" value={size.quantity} onChange={(ev) => setSize((s) => ({ ...s, quantity: ev.target.value }))} />
              </Field>
            </div>
            {sqft && <p className="text-sm"><strong>{t('Total area')}: {sqft} sq ft</strong></p>}
            <Field label="Site address">
              <textarea className="textarea" rows={2} maxLength={300} value={size.siteAddress} onChange={(ev) => setSize((s) => ({ ...s, siteAddress: ev.target.value }))} placeholder={t('Shop / building, road, area, city')} />
            </Field>
            <Field label="Google Maps link" hint="Optional: open Google Maps → Share → Copy link">
              <input className="input" type="url" value={size.mapLink} onChange={(ev) => setSize((s) => ({ ...s, mapLink: ev.target.value }))} placeholder="https://maps.app.goo.gl/…" />
            </Field>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-sm" disabled={busy === 'size'}>
                {busy === 'size' ? <span className="spinner" aria-hidden="true" /> : <Save size={14} />} {t('Save size & site')}
              </button>
              {e.signage?.mapLink && (
                <a className="btn btn-sm btn-ghost" href={e.signage.mapLink} target="_blank" rel="noopener noreferrer">
                  <MapPin size={14} /> {t('Open map')}
                </a>
              )}
            </div>
          </form>
        ) : (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowSize(true)} style={{ alignSelf: 'flex-start' }}>
            <Ruler size={14} /> {t('Add hoarding size / site')}
          </button>
        )}

        {/* Installation */}
        <div className="work-box">
          <div className="row-between">
            <p className="work-box-title">
              <Truck size={15} aria-hidden="true" /> {t('Installation')}
            </p>
            <span className={`badge ${INSTALL[installStatus][1] ? `badge-${INSTALL[installStatus][1]}` : ''}`}>{t(INSTALL[installStatus][0])}</span>
          </div>
          <label className="check">
            <input type="checkbox" checked={needsInstall} disabled={busy === 'need'} onChange={(ev) => save('need', { install: { needed: ev.target.checked } })} /> {t('Our team will install this')}
          </label>

          {needsInstall && (
            <>
              {!teams.length && (
                <p className="text-sm muted">
                  {t('Add your teams first in')}{' '}
                  <Link className="link" to="/admin/settings#teams">
                    {t('Settings → Installation teams')}
                  </Link>
                </p>
              )}
              <form
                className="stack"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  save('install', { siteVisitDate: ins.siteVisitDate || null, install: { teamId: ins.teamId, date: ins.date || null, time: ins.time, note: ins.note } }, 'Installation saved');
                }}
              >
                <div className="form-grid">
                  <Field label="Team">
                    <select className="select" value={ins.teamId} onChange={(ev) => setIns((s) => ({ ...s, teamId: ev.target.value }))}>
                      <option value="">{t('— Choose team —')}</option>
                      {teams.map((x) => (
                        <option key={x._id} value={x._id}>
                          {x.name}
                          {x.leaderName ? ` (${x.leaderName})` : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Site visit (optional)">
                    <input className="input" type="date" value={ins.siteVisitDate} onChange={(ev) => setIns((s) => ({ ...s, siteVisitDate: ev.target.value }))} />
                  </Field>
                  <Field label="Installation date">
                    <input className="input" type="date" value={ins.date} onChange={(ev) => setIns((s) => ({ ...s, date: ev.target.value }))} />
                  </Field>
                  <Field label="Time">
                    <select className="select" value={ins.time} onChange={(ev) => setIns((s) => ({ ...s, time: ev.target.value }))}>
                      <option value="">{t('Any time')}</option>
                      {TIME_SLOTS.map((slot) => (
                        <option key={slot} value={slot}>
                          {t(slot)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Note for the team">
                  <input className="input" maxLength={1000} value={ins.note} onChange={(ev) => setIns((s) => ({ ...s, note: ev.target.value }))} placeholder={t('e.g. Ladder needed, 2nd floor, call before going')} />
                </Field>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-sm btn-primary" disabled={busy === 'install'}>
                    {busy === 'install' ? <span className="spinner" aria-hidden="true" /> : <CalendarDays size={14} />} {t('Save schedule')}
                  </button>
                  {card ? (
                    <a className="btn btn-sm btn-whatsapp" href={card} target="_blank" rel="noopener noreferrer">
                      <WhatsAppIcon size={15} /> {t('Send job to team')}
                    </a>
                  ) : (
                    work.teamId && <span className="text-xs muted">{t('Add the team leader’s mobile number in Settings to send the job on WhatsApp.')}</span>
                  )}
                </div>
              </form>

              {work.teamName && (
                <p className="text-sm row" style={{ gap: 6 }}>
                  <Users size={14} aria-hidden="true" /> {work.teamName}
                  {team?.members ? <span className="muted">· {team.members}</span> : null}
                </p>
              )}

              {/* Proof photos */}
              <div>
                <p className="field-label">{t('Photos after installation')}</p>
                {(work.photos || []).length > 0 && (
                  <ul className="thumb-grid">
                    {work.photos.map((p, idx) => (
                      <li key={p._id}>
                        <a href={p.data} target="_blank" rel="noopener noreferrer">
                          <img src={p.data} alt={t('Installation photo {n}', { n: idx + 1 })} />
                        </a>
                        <button type="button" className="thumb-download" onClick={() => run('photo', () => adminRemoveWorkPhoto(e.enquiryNumber, p._id), 'Photo removed')} aria-label={t('Remove photo')}>
                          <Trash2 size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(ev) => { addPhotos(ev.target.files); ev.target.value = ''; }} />
                <button type="button" className="btn btn-sm" disabled={busy === 'photo'} onClick={() => fileRef.current?.click()}>
                  {busy === 'photo' ? <span className="spinner" aria-hidden="true" /> : <Camera size={14} />} {t('Add photos')}
                </button>
              </div>

              {installStatus !== 'DONE' ? (
                <button type="button" className="btn btn-block btn-primary" disabled={busy === 'done' || installStatus === 'TO_SCHEDULE'} onClick={() => save('done', { install: { status: 'DONE' } }, 'Marked as installed')} title={installStatus === 'TO_SCHEDULE' ? t('Pick the installation date first.') : undefined}>
                  <Check size={16} /> {t('Mark installed')}
                </button>
              ) : (
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy === 'done'} onClick={() => save('done', { install: { status: work.installDate ? 'SCHEDULED' : 'TO_SCHEDULE' } }, 'Saved')}>
                  {t('Undo: not installed yet')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Panel>
  );
};

export default WorkPanel;
