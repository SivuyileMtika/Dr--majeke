import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Loader2, Check, X, Trash2, Lock, Plus, AlertTriangle, HeartPulse, Pill,
  FileText, CalendarDays, Stethoscope, History, ChevronDown, ChevronRight,
} from 'lucide-react';
import { clinicalApi } from '../api';
import { searchIcd10, ICD10_PATTERN } from '../icd10';

export const CONSULT_CSS = `
  .cx { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .cx-hdr {
    background: #fff; border-bottom: 1px solid #e5e7eb; padding: 12px 20px;
    display: flex; align-items: center; gap: 14px; flex-wrap: wrap; flex-shrink: 0;
  }
  .cx-name { font-size: 17px; font-weight: 700; color: #111827; }
  .cx-meta { font-size: 12px; color: #6b7280; display: flex; gap: 10px; flex-wrap: wrap; margin-top: 2px; }
  .cx-chip { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 4px; }
  .cx-save { font-size: 12px; color: #9ca3af; display: flex; align-items: center; gap: 5px; }
  .cx-body { flex: 1; min-height: 0; display: flex; overflow: hidden; }
  .cx-main { flex: 1; overflow-y: auto; padding: 18px 20px 40px; min-width: 0; }
  .cx-side { width: 300px; flex-shrink: 0; border-left: 1px solid #e5e7eb; background: #fff; overflow-y: auto; padding: 16px; }
  .cx-main fieldset { border: none; padding: 0; margin: 0; min-width: 0; }
  .cx-sec { background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 16px; margin-bottom: 14px; }
  .cx-sec-title {
    font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: #6b7280;
    display: flex; align-items: center; gap: 6px; margin-bottom: 10px;
  }
  .cx-lbl { display: block; font-size: 12px; font-weight: 600; color: #374151; margin-bottom: 4px; }
  .cx-in {
    width: 100%; border: 1px solid #d1d5db; border-radius: 5px; padding: 7px 10px;
    font-size: 13px; font-family: inherit; color: #111827; background: #fff; outline: none;
  }
  .cx-in:focus { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.1); }
  .cx-in:disabled { background: #f9fafb; color: #374151; }
  textarea.cx-in { resize: vertical; min-height: 64px; line-height: 1.5; }
  .cx-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 10px; }
  .cx-row { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; flex-wrap: wrap; }
  .cx-btn {
    display: inline-flex; align-items: center; gap: 5px; border-radius: 5px; padding: 6px 12px;
    font-size: 12px; font-weight: 600; cursor: pointer; border: 1px solid #d1d5db; background: #fff; color: #374151;
  }
  .cx-btn:hover { border-color: #9ca3af; }
  .cx-btn:disabled { opacity: .5; cursor: not-allowed; }
  .cx-btn.primary { background: #16a34a; border-color: #16a34a; color: #fff; }
  .cx-btn.primary:hover { background: #15803d; }
  .cx-btn.danger { color: #dc2626; border-color: #fca5a5; }
  .cx-icon-btn { background: none; border: none; cursor: pointer; color: #9ca3af; padding: 4px; display: flex; }
  .cx-icon-btn:hover { color: #dc2626; }
  .cx-sugg { border: 1px solid #e5e7eb; border-radius: 6px; margin-top: 4px; background: #fff; max-height: 240px; overflow-y: auto; }
  .cx-sugg div { padding: 7px 10px; font-size: 13px; cursor: pointer; border-bottom: 1px solid #f3f4f6; }
  .cx-sugg div:hover { background: #f9fafb; }
  .cx-code { font-family: ui-monospace, Menlo, Consolas, monospace; font-weight: 700; color: #1d4ed8; }
  .cx-tag {
    display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 500;
    padding: 3px 8px; border-radius: 4px; margin: 0 6px 6px 0; background: #f3f4f6; color: #374151;
  }
  .cx-tag.alert { background: #fee2e2; color: #991b1b; font-weight: 600; }
  .cx-tag button { background: none; border: none; cursor: pointer; color: inherit; opacity: .6; display: flex; padding: 0; }
  .cx-side h4 {
    font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: #6b7280;
    margin: 4px 0 8px; display: flex; align-items: center; gap: 6px;
  }
  .cx-side-block { margin-bottom: 18px; }
  .cx-visit { border: 1px solid #f3f4f6; border-radius: 6px; padding: 8px 10px; margin-bottom: 6px; font-size: 12px; cursor: pointer; }
  .cx-visit:hover { background: #f9fafb; }
  .cx-amend { border-left: 3px solid #f59e0b; background: #fffbeb; padding: 8px 10px; border-radius: 0 5px 5px 0; margin-bottom: 8px; font-size: 13px; }
  .cx-err { font-size: 12px; color: #b91c1c; background: #fee2e2; border-radius: 5px; padding: 8px 10px; margin-bottom: 12px; }
  @media (max-width: 900px) {
    .cx-body { flex-direction: column; overflow-y: auto; }
    .cx-main { overflow: visible; }
    .cx-side { width: 100%; border-left: none; border-top: 1px solid #e5e7eb; overflow: visible; }
  }
`;

const EDITABLE = ['vitals', 'presenting_complaint', 'history', 'examination', 'diagnoses', 'plan', 'prescriptions', 'sick_note', 'follow_up'];
const pick = c => Object.fromEntries(EDITABLE.map(k => [k, c[k]]));

const VITALS = [
  ['bp_systolic', 'BP systolic', 'mmHg'], ['bp_diastolic', 'BP diastolic', 'mmHg'], ['pulse', 'Pulse', 'bpm'],
  ['temperature', 'Temp', '°C'], ['resp_rate', 'Resp. rate', '/min'], ['spo2', 'SpO₂', '%'],
  ['weight_kg', 'Weight', 'kg'], ['height_cm', 'Height', 'cm'], ['glucose', 'Glucose', 'mmol/L'],
];

// Age and sex from a South African ID number (YYMMDD SSSS C A Z), falling
// back to a stored date of birth. Display only.
function demographics(patient) {
  let dob = patient?.date_of_birth || null;
  let sex = null;
  const id = (patient?.id_number || '').replace(/\D/g, '');
  if (id.length === 13) {
    const yy = Number(id.slice(0, 2));
    const century = yy > new Date().getFullYear() % 100 ? 1900 : 2000;
    dob = dob || `${century + yy}-${id.slice(2, 4)}-${id.slice(4, 6)}`;
    sex = Number(id.slice(6, 10)) >= 5000 ? 'M' : 'F';
  }
  let age = null;
  if (dob) {
    const d = new Date(dob + 'T00:00:00'), now = new Date();
    if (!Number.isNaN(d.getTime())) {
      age = now.getFullYear() - d.getFullYear() - (now < new Date(now.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
    }
  }
  return { age, sex };
}

const fmtDay = iso => (iso ? new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtDayTime = iso => (iso ? new Date(iso).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function Section({ title, icon, children }) {
  return (
    <div className="cx-sec">
      <div className="cx-sec-title">{icon}{title}</div>
      {children}
    </div>
  );
}

// ── Diagnoses ───────────────────────────────────────────────────────────

function DiagnosisPicker({ value, onChange }) {
  const [q, setQ] = useState('');
  const suggestions = searchIcd10(q);
  const typedCode = q.trim().toUpperCase();
  const codeIsValid = ICD10_PATTERN.test(typedCode) && !suggestions.some(s => s.code === typedCode);

  const add = d => {
    onChange([...value, { code: d.code || null, description: d.description || '', primary: value.length === 0 }]);
    setQ('');
  };
  const update = (i, patch) => onChange(value.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const makePrimary = i => onChange(value.map((d, j) => ({ ...d, primary: j === i })));
  const remove = i => {
    const next = value.filter((_, j) => j !== i);
    if (next.length && !next.some(d => d.primary)) next[0] = { ...next[0], primary: true };
    onChange(next);
  };

  return (
    <div>
      {value.map((d, i) => (
        <div className="cx-row" key={i}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#6b7280', width: 70 }}>
            <input type="radio" checked={!!d.primary} onChange={() => makePrimary(i)} /> Primary
          </label>
          <span className="cx-code" style={{ width: 60 }}>{d.code || '—'}</span>
          <input className="cx-in" style={{ flex: 1, minWidth: 160 }} value={d.description || ''}
            placeholder="Description" onChange={e => update(i, { description: e.target.value })} />
          <button className="cx-icon-btn" onClick={() => remove(i)} title="Remove"><X size={14} /></button>
        </div>
      ))}
      <input className="cx-in" value={q} onChange={e => setQ(e.target.value)}
        placeholder="Search ICD-10 by code or description (e.g. J06 or tonsillitis)…" />
      {q.trim() && (
        <div className="cx-sugg">
          {suggestions.map(s => (
            <div key={s.code} onClick={() => add(s)}><span className="cx-code">{s.code}</span> &nbsp;{s.description}</div>
          ))}
          {codeIsValid && <div onClick={() => add({ code: typedCode })}>Use code <span className="cx-code">{typedCode}</span> (enter description)</div>}
          <div onClick={() => add({ description: q.trim() })} style={{ color: '#6b7280' }}>
            Add “{q.trim()}” without a code <span style={{ fontSize: 11 }}>(needed later for medical aid billing)</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Prescriptions ───────────────────────────────────────────────────────

const RX_COLS = [['medicine', 'Medicine & strength', 2], ['dose', 'Dose', 1], ['frequency', 'Frequency', 1], ['duration', 'Duration', 1], ['quantity', 'Qty', .6]];

function Prescriptions({ value, onChange }) {
  const update = (i, k, v) => onChange(value.map((rx, j) => (j === i ? { ...rx, [k]: v } : rx)));
  return (
    <div>
      {value.map((rx, i) => (
        <div key={i} style={{ borderBottom: '1px solid #f3f4f6', paddingBottom: 8, marginBottom: 8 }}>
          <div className="cx-row" style={{ marginBottom: 6 }}>
            {RX_COLS.map(([k, label, flex]) => (
              <input key={k} className="cx-in" style={{ flex, minWidth: 70 }} placeholder={label}
                value={rx[k] || ''} onChange={e => update(i, k, e.target.value)} />
            ))}
            <button className="cx-icon-btn" onClick={() => onChange(value.filter((_, j) => j !== i))} title="Remove"><X size={14} /></button>
          </div>
          <input className="cx-in" placeholder="Instructions (optional), e.g. after meals" value={rx.instructions || ''}
            onChange={e => update(i, 'instructions', e.target.value)} />
        </div>
      ))}
      <button className="cx-btn" onClick={() => onChange([...value, {}])}><Plus size={12} /> Add medicine</button>
    </div>
  );
}

// ── Side panel: standing background + past visits ───────────────────────

function TagList({ items, onChange, alert, placeholder }) {
  const [draft, setDraft] = useState('');
  const add = () => { if (draft.trim()) { onChange([...items, draft.trim()]); setDraft(''); } };
  return (
    <div>
      {items.length === 0 && <div style={{ fontSize: 12, color: '#d1d5db', marginBottom: 6 }}>None recorded</div>}
      <div>
        {items.map((t, i) => (
          <span key={i} className={`cx-tag${alert ? ' alert' : ''}`}>
            {t}<button onClick={() => onChange(items.filter((_, j) => j !== i))}><X size={11} /></button>
          </span>
        ))}
      </div>
      <input className="cx-in" style={{ fontSize: 12, padding: '5px 8px' }} value={draft} placeholder={placeholder}
        onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} onBlur={add} />
    </div>
  );
}

function PastVisit({ c }) {
  const [open, setOpen] = useState(false);
  const primary = c.diagnoses?.find(d => d.primary) || c.diagnoses?.[0];
  return (
    <div className="cx-visit" onClick={() => setOpen(o => !o)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {fmtDay(c.started_at)}
        {c.status === 'draft' && <span className="cx-chip" style={{ background: '#fef9c3', color: '#92400e', marginLeft: 'auto' }}>Draft</span>}
      </div>
      <div style={{ color: '#6b7280', marginTop: 2 }}>
        {primary ? <>{primary.code && <span className="cx-code">{primary.code} </span>}{primary.description}</> : (c.presenting_complaint || 'No diagnosis')}
      </div>
      {open && (
        <div style={{ marginTop: 8, color: '#374151', lineHeight: 1.5 }} onClick={e => e.stopPropagation()}>
          {c.presenting_complaint && <div><strong>Complaint:</strong> {c.presenting_complaint}</div>}
          {c.examination && <div><strong>Exam:</strong> {c.examination}</div>}
          {c.diagnoses?.length > 1 && <div><strong>Diagnoses:</strong> {c.diagnoses.map(d => [d.code, d.description].filter(Boolean).join(' ')).join('; ')}</div>}
          {c.prescriptions?.length > 0 && <div><strong>Rx:</strong> {c.prescriptions.map(rx => [rx.medicine, rx.dose, rx.frequency, rx.duration].filter(Boolean).join(' ')).join('; ')}</div>}
          {c.plan && <div><strong>Plan:</strong> {c.plan}</div>}
          {c.amendments?.length > 0 && <div style={{ color: '#92400e' }}><strong>Amended</strong> ×{c.amendments.length}</div>}
          <div style={{ color: '#9ca3af', marginTop: 4 }}>{c.doctor_name}</div>
        </div>
      )}
    </div>
  );
}

// ── Editor ──────────────────────────────────────────────────────────────

export default function ConsultationEditor({ consultationId, onChanged, onClosed }) {
  const [c, setC]               = useState(null);
  const [form, setForm]         = useState(null);
  const [history, setHistory]   = useState(null);
  const [saveState, setSaveState] = useState('saved'); // saved | dirty | saving | error
  const [error, setError]       = useState(null);
  const [busy, setBusy]         = useState(false);
  const [amendment, setAmendment] = useState('');
  const formRef    = useRef(null);
  const versionRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    setC(null); setForm(null); setHistory(null); setError(null); setSaveState('saved');
    (async () => {
      try {
        const { data } = await clinicalApi('get', `/consultations/${consultationId}`);
        if (cancelled) return;
        setC(data); setForm(pick(data)); formRef.current = pick(data);
        const h = await clinicalApi('get', `/patients/${data.patient_id}/history`);
        if (!cancelled) setHistory(h.data);
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    })();
    return () => { cancelled = true; };
  }, [consultationId]);

  const save = useCallback(async () => {
    const version = versionRef.current;
    setSaveState('saving');
    try {
      await clinicalApi('patch', `/consultations/${consultationId}`, formRef.current);
      if (versionRef.current === version) setSaveState('saved');
      setError(null);
      return true;
    } catch (e) {
      setSaveState('error');
      setError(e.message);
      return false;
    }
  }, [consultationId]);

  // Debounced autosave while the draft is being edited.
  useEffect(() => {
    if (saveState !== 'dirty') return;
    const t = setTimeout(save, 1200);
    return () => clearTimeout(t);
  }, [form, saveState, save]);

  // Switching to another patient (or closing the tab) inside the debounce
  // window mustn't lose the last edits: flush on unmount, and have the
  // browser warn before unloading while anything is unsaved.
  const unsavedRef = useRef(false);
  unsavedRef.current = saveState === 'dirty' || saveState === 'error';
  useEffect(() => {
    const warn = e => { if (unsavedRef.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      if (unsavedRef.current && formRef.current) {
        clinicalApi('patch', `/consultations/${consultationId}`, formRef.current).catch(() => {});
      }
    };
  }, [consultationId]);

  const set = (key, value) => {
    setForm(f => { const next = { ...f, [key]: value }; formRef.current = next; return next; });
    versionRef.current += 1;
    setSaveState('dirty');
  };
  const setVital = (key, value) => set('vitals', { ...form.vitals, [key]: value === '' ? null : value });

  const finalise = async () => {
    if (saveState !== 'saved' && !(await save())) return;
    if (!window.confirm('Finalise this consultation? It will be locked; later corrections are added as amendments.')) return;
    setBusy(true);
    try {
      const { data } = await clinicalApi('post', `/consultations/${consultationId}/finalise`);
      setC(data);
      onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!window.confirm('Discard this draft? The notes will be deleted and the patient goes back to the waiting room.')) return;
    setBusy(true);
    try {
      await clinicalApi('delete', `/consultations/${consultationId}`);
      onClosed?.();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const addAmendment = async () => {
    setBusy(true);
    try {
      const { data } = await clinicalApi('post', `/consultations/${consultationId}/amendments`, { text: amendment });
      setC(data); setAmendment('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async (key, value) => {
    const optimistic = { ...history.profile, [key]: value };
    setHistory(h => ({ ...h, profile: optimistic }));
    try {
      const { data } = await clinicalApi('put', `/patients/${c.patient_id}/profile`, { [key]: value });
      setHistory(h => ({ ...h, profile: data }));
    } catch (e) {
      setError(e.message);
    }
  };

  if (!c || !form) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af' }}>
        {error ? <div className="cx-err">{error}</div> : <Loader2 size={22} className="spinner" />}
      </div>
    );
  }

  const isFinal = c.status === 'final';
  const patient = history?.patient;
  const { age, sex } = demographics(patient);
  const v = form.vitals || {};
  const bmi = v.weight_kg && v.height_cm ? (v.weight_kg / ((v.height_cm / 100) ** 2)).toFixed(1) : null;
  const past = (history?.consultations || []).filter(x => x.id !== c.id);

  return (
    <div className="cx">
      <div className="cx-hdr">
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="cx-name">{c.patient_name}</div>
          <div className="cx-meta">
            {age != null && <span>{age} yrs{sex ? ` · ${sex}` : ''}</span>}
            <span>{c.patient_id}</span>
            {patient?.phone && <span>{patient.phone}</span>}
            {patient?.medical_aid && <span>{patient.medical_aid}{patient.membership_number ? ` #${patient.membership_number}` : ''}</span>}
            <span>Started {fmtDayTime(c.started_at)}</span>
          </div>
        </div>
        {isFinal
          ? <span className="cx-chip" style={{ background: '#dcfce7', color: '#14532d', display: 'flex', alignItems: 'center', gap: 4 }}><Lock size={11} /> Finalised {fmtDayTime(c.finalised_at)}</span>
          : <>
              <span className="cx-save">
                {saveState === 'saving' && <><Loader2 size={12} className="spinner" /> Saving…</>}
                {saveState === 'saved' && <><Check size={12} /> Saved</>}
                {saveState === 'dirty' && 'Unsaved changes'}
                {saveState === 'error' && <span style={{ color: '#b91c1c' }}>Not saved</span>}
              </span>
              <button className="cx-btn danger" disabled={busy} onClick={discard}><Trash2 size={12} /> Discard</button>
              <button className="cx-btn primary" disabled={busy || saveState === 'saving'} onClick={finalise}>
                {busy ? <Loader2 size={12} className="spinner" /> : <Lock size={12} />} Finalise
              </button>
            </>}
      </div>

      <div className="cx-body">
        <div className="cx-main">
          {error && <div className="cx-err">{error}</div>}
          {history?.profile?.allergies?.length > 0 && (
            <div className="cx-err" style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <AlertTriangle size={14} /> Allergies: {history.profile.allergies.join(', ')}
            </div>
          )}

          <fieldset disabled={isFinal}>
            <Section title="Vitals" icon={<HeartPulse size={12} />}>
              <div className="cx-grid">
                {VITALS.map(([k, label, unit]) => (
                  <div key={k}>
                    <label className="cx-lbl">{label} <span style={{ color: '#9ca3af', fontWeight: 400 }}>{unit}</span></label>
                    <input className="cx-in" type="number" step="any" value={v[k] ?? ''} onChange={e => setVital(k, e.target.value)} />
                  </div>
                ))}
                {bmi && <div><label className="cx-lbl">BMI</label><div style={{ padding: '7px 0', fontWeight: 600 }}>{bmi}</div></div>}
              </div>
            </Section>

            <Section title="Notes" icon={<FileText size={12} />}>
              {[['presenting_complaint', 'Presenting complaint'], ['history', 'History'], ['examination', 'Examination']].map(([k, label]) => (
                <div key={k} style={{ marginBottom: 10 }}>
                  <label className="cx-lbl">{label}</label>
                  <textarea className="cx-in" value={form[k] || ''} onChange={e => set(k, e.target.value)} />
                </div>
              ))}
            </Section>

            <Section title="Diagnosis (ICD-10)" icon={<Stethoscope size={12} />}>
              <DiagnosisPicker value={form.diagnoses || []} onChange={d => set('diagnoses', d)} />
            </Section>

            <Section title="Plan" icon={<FileText size={12} />}>
              <textarea className="cx-in" value={form.plan || ''} onChange={e => set('plan', e.target.value)}
                placeholder="Management, advice, referrals, investigations…" />
            </Section>

            <Section title="Prescription" icon={<Pill size={12} />}>
              <Prescriptions value={form.prescriptions || []} onChange={rx => set('prescriptions', rx)} />
            </Section>

            <Section title="Sick note & follow-up" icon={<CalendarDays size={12} />}>
              <div className="cx-row">
                <div style={{ flex: 1, minWidth: 130 }}>
                  <label className="cx-lbl">Off work from</label>
                  <input className="cx-in" type="date" value={form.sick_note?.from || ''}
                    onChange={e => set('sick_note', { ...form.sick_note, from: e.target.value })} />
                </div>
                <div style={{ flex: 1, minWidth: 130 }}>
                  <label className="cx-lbl">Until (inclusive)</label>
                  <input className="cx-in" type="date" value={form.sick_note?.to || ''}
                    onChange={e => set('sick_note', { ...form.sick_note, to: e.target.value })} />
                </div>
                <div style={{ flex: 2, minWidth: 180 }}>
                  <label className="cx-lbl">Sick note comment</label>
                  <input className="cx-in" value={form.sick_note?.comment || ''}
                    onChange={e => set('sick_note', { ...form.sick_note, comment: e.target.value })} />
                </div>
              </div>
              <div className="cx-row">
                <div style={{ flex: 1, minWidth: 130 }}>
                  <label className="cx-lbl">Follow-up date</label>
                  <input className="cx-in" type="date" value={form.follow_up?.date || ''}
                    onChange={e => set('follow_up', { ...form.follow_up, date: e.target.value })} />
                </div>
                <div style={{ flex: 3, minWidth: 180 }}>
                  <label className="cx-lbl">Follow-up note</label>
                  <input className="cx-in" value={form.follow_up?.note || ''}
                    onChange={e => set('follow_up', { ...form.follow_up, note: e.target.value })} />
                </div>
              </div>
            </Section>
          </fieldset>

          {isFinal && (
            <Section title="Amendments" icon={<History size={12} />}>
              {(c.amendments || []).length === 0 && <div style={{ fontSize: 12, color: '#9ca3af', marginBottom: 8 }}>No amendments.</div>}
              {(c.amendments || []).map((a, i) => (
                <div className="cx-amend" key={i}>
                  <div style={{ fontSize: 11, color: '#92400e', marginBottom: 2 }}>{fmtDayTime(a.at)} · {a.by}</div>
                  {a.text}
                </div>
              ))}
              <textarea className="cx-in" value={amendment} onChange={e => setAmendment(e.target.value)}
                placeholder="Add a correction or later finding. The original note stays unchanged." />
              <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                <button className="cx-btn" disabled={busy || !amendment.trim()} onClick={addAmendment}><Plus size={12} /> Add amendment</button>
              </div>
            </Section>
          )}
        </div>

        <div className="cx-side">
          {!history ? <Loader2 size={16} className="spinner" color="#9ca3af" /> : (
            <>
              <div className="cx-side-block">
                <h4><AlertTriangle size={12} /> Allergies</h4>
                <TagList items={history.profile.allergies || []} alert placeholder="Add allergy…" onChange={l => saveProfile('allergies', l)} />
              </div>
              <div className="cx-side-block">
                <h4><HeartPulse size={12} /> Chronic conditions</h4>
                <TagList items={history.profile.chronic_conditions || []} placeholder="Add condition…" onChange={l => saveProfile('chronic_conditions', l)} />
              </div>
              <div className="cx-side-block">
                <h4><Pill size={12} /> Current medication</h4>
                <TagList items={history.profile.current_medications || []} placeholder="Add medication…" onChange={l => saveProfile('current_medications', l)} />
              </div>
              <div className="cx-side-block">
                <h4><History size={12} /> Past visits ({past.length})</h4>
                {past.length === 0 && <div style={{ fontSize: 12, color: '#d1d5db' }}>First visit on record</div>}
                {past.map(p => <PastVisit key={p.id} c={p} />)}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
