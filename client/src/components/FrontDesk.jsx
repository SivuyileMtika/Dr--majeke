import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  X, Search, UserPlus, Loader2, Clock, Phone, Hash, CalendarDays,
  Check, UserCheck, UserX, Ban, Footprints, FileText,
} from 'lucide-react';
import { getAuthHeader } from '../authHeader';

const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:3000';

const pad      = n => String(n).padStart(2, '0');
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };

// Calls the server's /api/v1/staff routes with the signed-in user's ID
// token. Throws an Error carrying the server's message on failure.
export async function staffApi(method, path, body) {
  const headers = await getAuthHeader();
  try {
    const res = await axios({ method, url: `${API_BASE}/api/v1/staff${path}`, data: body, headers });
    return res.data;
  } catch (e) {
    throw new Error(e.response?.data?.error || 'Request failed');
  }
}

// ── Shared bits ─────────────────────────────────────────────────────────

const S = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 9999,
    display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px', overflowY: 'auto',
  },
  modal: {
    background: '#fff', borderRadius: 8, width: '100%', maxWidth: 520,
    boxShadow: '0 8px 40px rgba(0,0,0,.18)', overflow: 'hidden',
  },
  hdr:   { padding: '16px 20px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', gap: 10 },
  title: { fontWeight: 700, fontSize: 15, flex: 1, color: '#111827' },
  close: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', display: 'flex', alignItems: 'center', padding: 2 },
  body:  { padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 },
  label: { display: 'block', fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6 },
  hint:  { color: '#9ca3af', fontWeight: 400 },
  input: {
    width: '100%', border: '1px solid #d1d5db', borderRadius: 5, padding: '8px 11px',
    fontSize: 13, fontFamily: 'inherit', color: '#111827', outline: 'none', background: '#fff',
  },
  footer: { padding: '0 20px 18px', display: 'flex', gap: 9, justifyContent: 'flex-end', alignItems: 'center' },
  cancelBtn: {
    background: 'none', border: '1px solid #d1d5db', borderRadius: 5,
    padding: '7px 16px', fontSize: 13, fontWeight: 500, color: '#6b7280', cursor: 'pointer',
  },
  error: { fontSize: 12, color: '#b91c1c', background: '#fee2e2', borderRadius: 5, padding: '8px 10px' },
  note:  { fontSize: 12, color: '#92400e', background: '#fef9c3', borderRadius: 5, padding: '8px 10px' },
  chip: active => ({
    padding: '6px 12px', borderRadius: 5, fontSize: 12, fontWeight: 600, cursor: 'pointer',
    border: `1px solid ${active ? '#111827' : '#d1d5db'}`,
    background: active ? '#111827' : '#fff', color: active ? '#fff' : '#374151',
  }),
};

function Field({ label, hint, children }) {
  return (
    <div>
      <label style={S.label}>{label} {hint && <span style={S.hint}>({hint})</span>}</label>
      {children}
    </div>
  );
}

function Modal({ title, icon, onClose, children, footer }) {
  return (
    // No close-on-backdrop-click: a stray click shouldn't throw away a
    // half-filled booking.
    <div style={S.overlay}>
      <div style={S.modal}>
        <div style={S.hdr}>
          {icon}
          <span style={S.title}>{title}</span>
          <button style={S.close} onClick={onClose}><X size={16} /></button>
        </div>
        <div style={S.body}>{children}</div>
        <div style={S.footer}>{footer}</div>
      </div>
    </div>
  );
}

// ── Patient picker: search existing, or register a new patient ─────────

function PatientPicker({ patient, onSelect }) {
  const [q, setQ]             = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating]   = useState(false);
  const [form, setForm]       = useState({ name: '', phone: '', id_number: '', date_of_birth: '' });
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState(null);
  const [note, setNote]       = useState(null);

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await staffApi('get', `/patients?q=${encodeURIComponent(q.trim())}`);
        if (!cancelled) { setResults(res.data); setError(null); }
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q]);

  const register = async () => {
    setSaving(true); setError(null);
    try {
      const res = await staffApi('post', '/patients', form);
      setNote(res.existing ? `This phone number already belongs to ${res.data.name || res.data.id} — using their existing record.` : null);
      setCreating(false);
      onSelect(res.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (patient) {
    return (
      <div>
        <label style={S.label}>Patient</label>
        {note && <div style={{ ...S.note, marginBottom: 8 }}>{note}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid #e5e7eb', borderRadius: 6, padding: '10px 12px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{patient.name || <span style={{ color: '#9ca3af' }}>No name on file</span>}</div>
            <div style={{ fontSize: 12, color: '#6b7280', display: 'flex', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><Phone size={10} />{patient.phone}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><Hash size={10} />{patient.id}</span>
              {patient.id_number && <span>ID {patient.id_number}</span>}
            </div>
          </div>
          <button style={S.cancelBtn} onClick={() => { onSelect(null); setNote(null); }}>Change</button>
        </div>
      </div>
    );
  }

  if (creating) {
    const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, border: '1px solid #e5e7eb', borderRadius: 6, padding: 12 }}>
        <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}><UserPlus size={14} /> New patient</div>
        <Field label="Full name"><input style={S.input} value={form.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Cellphone"><input style={S.input} value={form.phone} onChange={set('phone')} placeholder="e.g. 082 123 4567" /></Field>
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ flex: 1 }}><Field label="ID number" hint="optional"><input style={S.input} value={form.id_number} onChange={set('id_number')} /></Field></div>
          <div style={{ flex: 1 }}><Field label="Date of birth" hint="optional"><input style={S.input} type="date" value={form.date_of_birth} onChange={set('date_of_birth')} /></Field></div>
        </div>
        {error && <div style={S.error}>{error}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button style={S.cancelBtn} onClick={() => { setCreating(false); setError(null); }}>Back to search</button>
          <button className="btn-a" disabled={saving || !form.name.trim() || !form.phone.trim()} onClick={register}>
            {saving ? <Loader2 size={12} className="spinner" /> : <Check size={12} />} Save patient
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <label style={S.label}>Patient <span style={S.hint}>(name, cellphone or patient ID)</span></label>
      <div style={{ position: 'relative' }}>
        <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }} />
        <input style={{ ...S.input, paddingLeft: 30 }} value={q} onChange={e => setQ(e.target.value)} autoFocus placeholder="Start typing…" />
        {searching && <Loader2 size={13} className="spinner" style={{ position: 'absolute', right: 10, top: '50%', marginTop: -6, color: '#9ca3af' }} />}
      </div>
      {error && <div style={{ ...S.error, marginTop: 8 }}>{error}</div>}
      {results.length > 0 && (
        <div style={{ border: '1px solid #e5e7eb', borderRadius: 6, marginTop: 6, maxHeight: 220, overflowY: 'auto' }}>
          {results.map(p => (
            <div key={p.id} onClick={() => onSelect(p)}
              style={{ padding: '9px 12px', cursor: 'pointer', borderBottom: '1px solid #f3f4f6' }}
              onMouseEnter={e => { e.currentTarget.style.background = '#f9fafb'; }}
              onMouseLeave={e => { e.currentTarget.style.background = '#fff'; }}>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{p.name || 'No name on file'}</div>
              <div style={{ fontSize: 12, color: '#6b7280' }}>{p.phone} · {p.id}{p.id_number ? ` · ID ${p.id_number}` : ''}</div>
            </div>
          ))}
        </div>
      )}
      {q.trim().length >= 2 && !searching && results.length === 0 && !error && (
        <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 8 }}>No matching patients.</div>
      )}
      <button style={{ ...S.cancelBtn, marginTop: 10, display: 'flex', alignItems: 'center', gap: 6 }}
        onClick={() => { setCreating(true); setForm(f => ({ ...f, ...(/\d{6,}/.test(q.replace(/\s/g, '')) ? { phone: q } : { name: q }) })); }}>
        <UserPlus size={13} /> New patient
      </button>
    </div>
  );
}

// ── New booking / walk-in ───────────────────────────────────────────────

export function NewVisitModal({ mode, onClose, onDone }) {
  const isWalkIn = mode === 'walkin';
  const [patient, setPatient] = useState(null);
  const [patientName, setPatientName] = useState('');
  const [date, setDate]       = useState(todayStr());
  const [slots, setSlots]     = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [time, setTime]       = useState('');
  const [reason, setReason]   = useState('');
  const [payment, setPayment] = useState('cash');
  const [aids, setAids]       = useState([]);
  const [aid, setAid]         = useState({ medical_aid: '', medical_plan: '', membership_number: '' });
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState(null);

  useEffect(() => {
    axios.get(`${API_BASE}/medical-aids`).then(r => setAids(r.data.data || [])).catch(() => {});
  }, []);

  // Prefill payment details from what's on file for this patient.
  useEffect(() => {
    if (!patient) return;
    setPatientName(patient.name || '');
    if (patient.medical_aid) {
      setPayment('medical_aid');
      setAid({ medical_aid: patient.medical_aid || '', medical_plan: patient.medical_plan || '', membership_number: patient.membership_number || '' });
    }
  }, [patient]);

  useEffect(() => {
    if (isWalkIn || !date) return;
    let cancelled = false;
    setSlotsLoading(true); setTime('');
    staffApi('get', `/slots?date=${date}`)
      .then(res => { if (!cancelled) setSlots(res.data); })
      .catch(e => { if (!cancelled) { setSlots([]); setError(e.message); } })
      .finally(() => { if (!cancelled) setSlotsLoading(false); });
    return () => { cancelled = true; };
  }, [date, isWalkIn]);

  const plans = aids.find(a => a.name === aid.medical_aid)?.plans || [];
  const canSubmit = patient && (patient.name || patientName.trim()) && (isWalkIn || (date && time)) && !saving;

  const submit = async () => {
    setSaving(true); setError(null);
    try {
      const body = {
        patient_id: patient.id,
        patient_name: patientName.trim() || undefined,
        reason_for_visit: reason.trim() || null,
        payment_method: payment,
        ...(payment === 'medical_aid' ? aid : {}),
      };
      if (isWalkIn) {
        await staffApi('post', '/walk-ins', body);
        onDone(`${patientName || patient.name} added to today's queue`);
      } else {
        await staffApi('post', '/bookings', { ...body, date, time });
        onDone(`Booked ${patientName || patient.name} for ${date} at ${time}`);
      }
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isWalkIn ? 'Add walk-in' : 'New booking'}
      icon={isWalkIn ? <Footprints size={17} color="#2563eb" /> : <CalendarDays size={17} color="#2563eb" />}
      onClose={onClose}
      footer={<>
        <button style={S.cancelBtn} onClick={onClose}>Cancel</button>
        <button className="btn-a" style={{ padding: '7px 16px', fontSize: 13 }} disabled={!canSubmit} onClick={submit}>
          {saving ? <Loader2 size={13} className="spinner" /> : <Check size={13} />}
          {isWalkIn ? 'Add to queue' : 'Confirm booking'}
        </button>
      </>}
    >
      <PatientPicker patient={patient} onSelect={setPatient} />

      {patient && (
        <>
          {!patient.name && (
            <Field label="Patient name" hint="none on file yet">
              <input style={S.input} value={patientName} onChange={e => setPatientName(e.target.value)} autoFocus />
            </Field>
          )}

          {!isWalkIn && (
            <>
              <Field label="Date">
                <input style={S.input} type="date" value={date} min={todayStr()} onChange={e => setDate(e.target.value)} />
              </Field>
              <Field label="Time">
                {slotsLoading
                  ? <Loader2 size={14} className="spinner" color="#9ca3af" />
                  : slots.length === 0
                    ? <div style={{ fontSize: 12, color: '#9ca3af' }}>No free slots on this date.</div>
                    : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {slots.map(t => <button key={t} style={S.chip(time === t)} onClick={() => setTime(t)}>{t}</button>)}
                      </div>}
              </Field>
            </>
          )}

          <Field label="Reason for visit" hint="optional">
            <textarea style={{ ...S.input, minHeight: 60, resize: 'vertical' }} value={reason} onChange={e => setReason(e.target.value)} />
          </Field>

          <Field label="Payment">
            <div style={{ display: 'flex', gap: 6 }}>
              <button style={S.chip(payment === 'cash')} onClick={() => setPayment('cash')}>Cash</button>
              <button style={S.chip(payment === 'medical_aid')} onClick={() => setPayment('medical_aid')}>Medical aid</button>
            </div>
          </Field>

          {payment === 'medical_aid' && (
            <>
              <div style={{ display: 'flex', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <Field label="Medical aid">
                    <input style={S.input} list="fd-aids" value={aid.medical_aid}
                      onChange={e => setAid(a => ({ ...a, medical_aid: e.target.value }))} />
                    <datalist id="fd-aids">{aids.map(a => <option key={a.id} value={a.name} />)}</datalist>
                  </Field>
                </div>
                <div style={{ flex: 1 }}>
                  <Field label="Plan" hint="optional">
                    <input style={S.input} list="fd-plans" value={aid.medical_plan}
                      onChange={e => setAid(a => ({ ...a, medical_plan: e.target.value }))} />
                    <datalist id="fd-plans">{plans.map(p => <option key={p} value={p} />)}</datalist>
                  </Field>
                </div>
              </div>
              <Field label="Membership number">
                <input style={S.input} value={aid.membership_number} onChange={e => setAid(a => ({ ...a, membership_number: e.target.value }))} />
              </Field>
            </>
          )}
        </>
      )}

      {error && <div style={S.error}>{error}</div>}
    </Modal>
  );
}

// ── Cancel with optional reason ─────────────────────────────────────────

export function CancelVisitModal({ apt, loading, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  return (
    <Modal
      title="Cancel visit"
      icon={<Ban size={17} color="#dc2626" />}
      onClose={onClose}
      footer={<>
        <button style={S.cancelBtn} onClick={onClose}>Keep visit</button>
        <button className="btn-r" style={{ padding: '7px 16px', fontSize: 13 }} disabled={loading} onClick={() => onConfirm(reason)}>
          {loading ? <Loader2 size={13} className="spinner" /> : <Ban size={13} />} Cancel visit
        </button>
      </>}
    >
      <p style={{ fontSize: 13, color: '#6b7280' }}>
        Cancelling <strong style={{ color: '#111827' }}>{apt.patient_name}</strong> — {apt.date} at {apt.time}.
        {!apt.walk_in && ' The time slot will be freed for someone else.'}
      </p>
      <Field label="Reason" hint="optional, internal">
        <textarea style={{ ...S.input, minHeight: 70, resize: 'vertical' }} value={reason} onChange={e => setReason(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

// ── Today's queue ───────────────────────────────────────────────────────

const minutesSince = iso => {
  if (!iso) return null;
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 0 ? 0 : m;
};
const fmtWait = m => (m == null ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${pad(m % 60)}m`);

function QueueSection({ title, count, children, empty }) {
  return (
    <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ padding: '10px 16px', borderBottom: '1px solid #f3f4f6', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.5px', color: '#6b7280', display: 'flex', justifyContent: 'space-between' }}>
        <span>{title}</span><span>{count}</span>
      </div>
      {count === 0 ? <div style={{ padding: '20px 16px', fontSize: 13, color: '#d1d5db' }}>{empty}</div> : children}
    </div>
  );
}

function QueueRow({ apt, onOpen, children, meta }) {
  return (
    <div onClick={() => onOpen(apt)}
      style={{ padding: '11px 16px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', flexWrap: 'wrap' }}>
      <div style={{ width: 52, fontSize: 13, fontWeight: 600, color: '#2563eb', display: 'flex', alignItems: 'center', gap: 4 }}>
        <Clock size={11} />{apt.time}
      </div>
      <div style={{ flex: 1, minWidth: 160 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>
          {apt.patient_name || 'Unknown'}
          {apt.walk_in && <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 600, background: '#ede9fe', color: '#6d28d9', padding: '1px 6px', borderRadius: 4 }}>WALK-IN</span>}
        </div>
        <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span>{apt.payment_method === 'medical_aid' ? (apt.medical_aid || 'Medical aid') : 'Cash'}</span>
          {(apt.reason_for_visit || apt.reason) && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><FileText size={10} />{apt.reason_for_visit || apt.reason}</span>
          )}
          {meta}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6 }} onClick={e => e.stopPropagation()}>{children}</div>
    </div>
  );
}

const DONE_LABELS = {
  in_consultation: ['With doctor', '#1d4ed8', '#dbeafe'],
  completed:       ['Seen', '#14532d', '#dcfce7'],
  no_show:         ['No-show', '#7f1d1d', '#fee2e2'],
  cancelled:       ['Cancelled', '#374151', '#f3f4f6'],
};

export function TodayQueue({ appointments, onOpen, onStatus, onCancel, actionLoading }) {
  const [, tick] = useState(0);
  // Re-render every minute so waiting times stay current.
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(t); }, []);

  const today = todayStr();
  const todays = appointments.filter(a => a.date === today && a.status !== 'rejected');
  const byTime = (a, b) => (a.time || '').localeCompare(b.time || '');

  const waiting  = todays.filter(a => a.status === 'arrived').sort((a, b) => (a.arrived_at || '').localeCompare(b.arrived_at || ''));
  const expected = todays.filter(a => a.status === 'confirmed' || a.status === 'pending_approval').sort(byTime);
  const done     = todays.filter(a => DONE_LABELS[a.status]).sort(byTime);

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <QueueSection title="Waiting room" count={waiting.length} empty="Nobody waiting.">
        {waiting.map((apt, i) => (
          <QueueRow key={apt.id} apt={apt} onOpen={onOpen}
            meta={<span style={{ color: '#92400e', fontWeight: 600 }}>#{i + 1} · waiting {fmtWait(minutesSince(apt.arrived_at))}</span>}>
            <button className="btn-r" disabled={!!actionLoading[apt.id]} onClick={() => onCancel(apt)}><Ban size={12} /> Cancel</button>
          </QueueRow>
        ))}
      </QueueSection>

      <QueueSection title="Still expected today" count={expected.length} empty="No more bookings today.">
        {expected.map(apt => (
          <QueueRow key={apt.id} apt={apt} onOpen={onOpen}
            meta={apt.status === 'pending_approval' && <span style={{ color: '#92400e' }}>not yet approved</span>}>
            <button className="btn-a" disabled={!!actionLoading[apt.id]} onClick={() => onStatus(apt, 'arrived')}>
              {actionLoading[apt.id] ? <Loader2 size={12} className="spinner" /> : <UserCheck size={12} />} Arrived
            </button>
            <button className="btn-r" disabled={!!actionLoading[apt.id]} onClick={() => onStatus(apt, 'no_show')}><UserX size={12} /> No-show</button>
            <button className="btn-r" disabled={!!actionLoading[apt.id]} onClick={() => onCancel(apt)}><Ban size={12} /></button>
          </QueueRow>
        ))}
      </QueueSection>

      <QueueSection title="Done" count={done.length} empty="Nothing yet.">
        {done.map(apt => {
          const [label, color, bg] = DONE_LABELS[apt.status];
          return (
            <QueueRow key={apt.id} apt={apt} onOpen={onOpen}>
              <span className="status-badge" style={{ color, background: bg }}>{label}</span>
            </QueueRow>
          );
        })}
      </QueueSection>
    </div>
  );
}
