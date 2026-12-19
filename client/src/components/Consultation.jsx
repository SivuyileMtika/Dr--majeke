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
  .cx-quick { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
  .cx-qbtn {
    font-size: 12px; font-weight: 500; padding: 4px 10px; border-radius: 14px; cursor: pointer;
    border: 1px solid #d1d5db; background: #fff; color: #374151;
  }
  .cx-qbtn:hover { border-color: #2563eb; color: #1d4ed8; background: #eff6ff; }
  .cx-qbtn.on { border-color: #2563eb; background: #2563eb; color: #fff; }
  .cx-add { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 14px; }
  .cx-add button {
    font-size: 12px; font-weight: 600; color: #2563eb; background: none; border: 1px dashed #93c5fd;
    border-radius: 5px; padding: 5px 12px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;
  }
  .cx-add button:hover { background: #eff6ff; }
  .cx-sec-close { margin-left: auto; background: none; border: none; color: #9ca3af; cursor: pointer; display: flex; padding: 0; }
  .cx-sec-close:hover { color: #6b7280; }
  .cx-err { font-size: 12px; color: #b91c1c; background: #fee2e2; border-radius: 5px; padding: 8px 10px; margin-bottom: 12px; }
  @media (max-width: 600px) {
    .cx-hdr { padding: 12px 16px; gap: 10px; }
    .cx-hdr .cx-btn { flex: 1; justify-content: center; padding: 8px 12px; }
    .cx-main { padding: 14px 12px 32px; }
    .cx-sec { padding: 12px; }
  }
  @media (max-width: 900px) {
    .cx-body { flex-direction: column; overflow-y: auto; }
    .cx-main { overflow: visible; }
    .cx-side { width: 100%; border-left: none; border-top: 1px solid #e5e7eb; overflow: visible; }
  }
`;

const EDITABLE = ['vitals', 'presenting_complaint', 'notes', 'history', 'examination', 'diagnoses', 'plan', 'prescriptions', 'sick_note', 'follow_up'];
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

const OPTIONAL = [['vitals', 'Vitals'], ['sick_note', 'Sick note'], ['follow_up', 'Follow-up'], ['detail', 'Detailed notes']];

// Local YYYY-MM-DD, `plusDays` from today.
function isoToday(plusDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + plusDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const fmtDay = iso => (iso ? new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtDayTime = iso => (iso ? new Date(iso).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function Section({ title, icon, children, onClose }) {
  return (
    <div className="cx-sec">
      <div className="cx-sec-title">
        {icon}{title}
        {onClose && <button className="cx-sec-close" onClick={onClose} title="Hide"><X size={13} /></button>}
      </div>
      {children}
    </div>
  );
}

// ── Diagnoses ───────────────────────────────────────────────────────────

// One-click buttons for the conditions a GP codes most. Anything else goes
// through the search box below them.
const COMMON_DX = [
  ['J06.9', 'URTI'], ['J02.9', 'Pharyngitis'], ['I10', 'Hypertension'], ['E11.9', 'Type 2 diabetes'],
  ['N39.0', 'UTI'], ['A09.9', 'Gastroenteritis'], ['M54.5', 'Low back pain'], ['R51', 'Headache'],
];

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

  const has = code => value.some(d => d.code === code);
  return (
    <div>
      <div className="cx-quick">
        {COMMON_DX.map(([code, label]) => (
          <button key={code} className={`cx-qbtn${has(code) ? ' on' : ''}`} title={code}
            onClick={() => (has(code)
              ? remove(value.findIndex(d => d.code === code))
              : add(searchIcd10(code, 1)[0] || { code, description: label }))}>
            {label}
          </button>
        ))}
      </div>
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
        placeholder="Other diagnosis: search by name or ICD-10 code…" />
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
// One line per medicine, written the way a script is ("Amoxicillin 500mg
// tds 5 days"). Stored in `medicine`; any separately-stored dose/frequency
// fields (older records) are shown alongside.

function Prescriptions({ value, onChange }) {
  const update = (i, v) => onChange(value.map((rx, j) => (j === i ? { ...rx, medicine: v } : rx)));
  const rows = value.length ? value : [{}];
  return (
    <div>
      {rows.map((rx, i) => {
        const extra = [rx.dose, rx.frequency, rx.duration, rx.quantity && `qty ${rx.quantity}`, rx.instructions].filter(Boolean).join(' · ');
        return (
          <div className="cx-row" key={i}>
            <input className="cx-in" style={{ flex: 1, minWidth: 200 }} value={rx.medicine || ''}
              placeholder="e.g. Amoxicillin 500mg 1 cap tds 5 days"
              onChange={e => (value.length ? update(i, e.target.value) : onChange([{ medicine: e.target.value }]))} />
            {extra && <span style={{ fontSize: 12, color: '#6b7280' }}>{extra}</span>}
            {value.length > 0 && (
              <button className="cx-icon-btn" onClick={() => onChange(value.filter((_, j) => j !== i))} title="Remove"><X size={14} /></button>
            )}
          </div>
        );
      })}
      {value.length > 0 && (
        <button className="cx-btn" onClick={() => onChange([...value, {}])}><Plus size={12} /> Another medicine</button>
      )}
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
          {c.presenting_complaint && <div><strong>Reason:</strong> {c.presenting_complaint}</div>}
          {c.notes && <div><strong>Notes:</strong> {c.notes}</div>}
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
  const [shown, setShown]       = useState({}); // optional sections opened by the doctor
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
    if (!window.confirm('Finish this consultation? The note will be locked; later corrections are added as amendments.')) return;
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

  // Optional sections stay hidden until the doctor adds them, or until
  // they already hold something (e.g. reopening a note, a finished note).
  const hasData = {
    vitals:    Object.values(v).some(x => x !== null && x !== ''),
    sick_note: !!(form.sick_note?.from || form.sick_note?.to || form.sick_note?.comment),
    follow_up: !!(form.follow_up?.date || form.follow_up?.note),
    detail:    !!(form.history || form.examination || form.plan),
  };
  const visible = k => shown[k] || hasData[k];
  const hide = k => (hasData[k] ? undefined : () => setShown(x => ({ ...x, [k]: false })));
  const sickDays = form.sick_note?.from === isoToday() && form.sick_note?.to
    ? Math.round((new Date(form.sick_note.to) - new Date(form.sick_note.from)) / 864e5) + 1
    : null;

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
          ? <span className="cx-chip" style={{ background: '#dcfce7', color: '#14532d', display: 'flex', alignItems: 'center', gap: 4 }}><Lock size={11} /> Finished {fmtDayTime(c.finalised_at)}</span>
          : <>
              <span className="cx-save">
                {saveState === 'saving' && <><Loader2 size={12} className="spinner" /> Saving…</>}
                {saveState === 'saved' && <><Check size={12} /> Saved</>}
                {saveState === 'dirty' && 'Unsaved changes'}
                {saveState === 'error' && <span style={{ color: '#b91c1c' }}>Not saved</span>}
              </span>
              <button className="cx-btn danger" disabled={busy} onClick={discard}><Trash2 size={12} /> Discard</button>
              <button className="cx-btn primary" disabled={busy || saveState === 'saving'} onClick={finalise}>
                {busy ? <Loader2 size={12} className="spinner" /> : <Check size={12} />} Finish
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
            <Section title="Consultation" icon={<FileText size={12} />}>
              <div style={{ marginBottom: 10 }}>
                <label className="cx-lbl">Reason for visit</label>
                <input className="cx-in" value={form.presenting_complaint || ''} onChange={e => set('presenting_complaint', e.target.value)} />
              </div>
              <label className="cx-lbl">Notes</label>
              <textarea className="cx-in" style={{ minHeight: 110 }} value={form.notes || ''} onChange={e => set('notes', e.target.value)}
                placeholder="Findings, what you did, advice given…" />
            </Section>

            <Section title="Diagnosis" icon={<Stethoscope size={12} />}>
              <DiagnosisPicker value={form.diagnoses || []} onChange={d => set('diagnoses', d)} />
            </Section>

            <Section title="Medicine" icon={<Pill size={12} />}>
              <Prescriptions value={form.prescriptions || []} onChange={rx => set('prescriptions', rx)} />
            </Section>

            {visible('vitals') && (
              <Section title="Vitals" icon={<HeartPulse size={12} />} onClose={hide('vitals')}>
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
            )}

            {visible('sick_note') && (
              <Section title="Sick note" icon={<CalendarDays size={12} />} onClose={hide('sick_note')}>
                <div className="cx-quick">
                  {[1, 2, 3, 5, 7].map(n => (
                    <button key={n} className={`cx-qbtn${sickDays === n ? ' on' : ''}`}
                      onClick={() => set('sick_note', { ...form.sick_note, from: isoToday(), to: isoToday(n - 1) })}>
                      {n} day{n > 1 ? 's' : ''}
                    </button>
                  ))}
                </div>
                <div className="cx-row">
                  <div style={{ flex: 1, minWidth: 130 }}>
                    <label className="cx-lbl">From</label>
                    <input className="cx-in" type="date" value={form.sick_note?.from || ''}
                      onChange={e => set('sick_note', { ...form.sick_note, from: e.target.value })} />
                  </div>
                  <div style={{ flex: 1, minWidth: 130 }}>
                    <label className="cx-lbl">Until (inclusive)</label>
                    <input className="cx-in" type="date" value={form.sick_note?.to || ''}
                      onChange={e => set('sick_note', { ...form.sick_note, to: e.target.value })} />
                  </div>
                  <div style={{ flex: 2, minWidth: 180 }}>
                    <label className="cx-lbl">Comment <span style={{ color: '#9ca3af', fontWeight: 400 }}>(optional)</span></label>
                    <input className="cx-in" value={form.sick_note?.comment || ''}
                      onChange={e => set('sick_note', { ...form.sick_note, comment: e.target.value })} />
                  </div>
                </div>
              </Section>
            )}

            {visible('follow_up') && (
              <Section title="Follow-up" icon={<CalendarDays size={12} />} onClose={hide('follow_up')}>
                <div className="cx-quick">
                  {[['1 week', 7], ['2 weeks', 14], ['1 month', 30], ['3 months', 91]].map(([label, days]) => (
                    <button key={label} className={`cx-qbtn${form.follow_up?.date === isoToday(days) ? ' on' : ''}`}
                      onClick={() => set('follow_up', { ...form.follow_up, date: isoToday(days) })}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="cx-row">
                  <div style={{ flex: 1, minWidth: 130 }}>
                    <label className="cx-lbl">Date</label>
                    <input className="cx-in" type="date" value={form.follow_up?.date || ''}
                      onChange={e => set('follow_up', { ...form.follow_up, date: e.target.value })} />
                  </div>
                  <div style={{ flex: 3, minWidth: 180 }}>
                    <label className="cx-lbl">Note <span style={{ color: '#9ca3af', fontWeight: 400 }}>(optional)</span></label>
                    <input className="cx-in" value={form.follow_up?.note || ''}
                      onChange={e => set('follow_up', { ...form.follow_up, note: e.target.value })} />
                  </div>
                </div>
              </Section>
            )}

            {visible('detail') && (
              <Section title="Detailed notes" icon={<FileText size={12} />} onClose={hide('detail')}>
                {[['history', 'History'], ['examination', 'Examination'], ['plan', 'Plan']].map(([k, label]) => (
                  <div key={k} style={{ marginBottom: 10 }}>
                    <label className="cx-lbl">{label}</label>
                    <textarea className="cx-in" value={form[k] || ''} onChange={e => set(k, e.target.value)} />
                  </div>
                ))}
              </Section>
            )}

            {!isFinal && OPTIONAL.some(([k]) => !visible(k)) && (
              <div className="cx-add">
                {OPTIONAL.filter(([k]) => !visible(k)).map(([k, label]) => (
                  <button key={k} onClick={() => setShown(x => ({ ...x, [k]: true }))}><Plus size={12} /> {label}</button>
                ))}
              </div>
            )}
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
