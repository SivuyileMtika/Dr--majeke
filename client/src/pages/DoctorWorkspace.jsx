import React, { useEffect, useState } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { Loader2, Play, Search, Stethoscope, Clock, FileText, CheckCircle2, AlertCircle } from 'lucide-react';
import { db } from '../firebase';
import { clinicalApi, staffApi } from '../api';
import ConsultationEditor, { CONSULT_CSS } from '../components/Consultation';

const pad = n => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const waitMins = iso => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000)) : null);

const CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: #f3f4f6; color: #111827; font-size: 14px; overflow: hidden;
  }
  .dw { display: flex; height: calc(100vh - 49px); }
  .dw-side { width: 290px; flex-shrink: 0; background: #fff; border-right: 1px solid #e5e7eb; display: flex; flex-direction: column; }
  .dw-side-scroll { flex: 1; overflow-y: auto; }
  .dw-search { padding: 12px; border-bottom: 1px solid #f3f4f6; position: relative; }
  .dw-search input {
    width: 100%; border: 1px solid #d1d5db; border-radius: 5px; padding: 7px 10px 7px 30px;
    font-size: 13px; outline: none; font-family: inherit;
  }
  .dw-search input:focus { border-color: #2563eb; }
  .dw-group { padding: 10px 12px 4px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: #6b7280; display: flex; justify-content: space-between; }
  .dw-item { padding: 9px 12px; border-left: 3px solid transparent; cursor: pointer; display: flex; align-items: center; gap: 8px; }
  .dw-item:hover { background: #f9fafb; }
  .dw-item.active { background: #eff6ff; border-left-color: #2563eb; }
  .dw-item-name { font-weight: 600; font-size: 13px; }
  .dw-item-meta { font-size: 11px; color: #6b7280; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dw-start {
    display: inline-flex; align-items: center; gap: 4px; background: #2563eb; color: #fff; border: none;
    border-radius: 4px; padding: 4px 9px; font-size: 11px; font-weight: 600; cursor: pointer; flex-shrink: 0;
  }
  .dw-start:hover { background: #1d4ed8; }
  .dw-start:disabled { opacity: .5; cursor: not-allowed; }
  .dw-empty-small { padding: 6px 12px 10px; font-size: 12px; color: #d1d5db; }
  .dw-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .dw-placeholder { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #9ca3af; gap: 10px; font-size: 13px; padding: 20px; text-align: center; }
  .spinner { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (max-width: 760px) {
    .dw { flex-direction: column; height: auto; }
    body { overflow: auto; }
    .dw-side { width: 100%; max-height: 45vh; border-right: none; border-bottom: 1px solid #e5e7eb; }
  }
  ${CONSULT_CSS}
`;

function QueueItem({ apt, active, onClick, meta, action }) {
  return (
    <div className={`dw-item${active ? ' active' : ''}`} onClick={onClick}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="dw-item-name">{apt.patient_name || 'Unknown'}</div>
        <div className="dw-item-meta">{meta}</div>
      </div>
      {action}
    </div>
  );
}

// The doctor's page: today's queue on the left, the open consultation on
// the right. Reads today's appointments live (doctor claim, see
// firestore.rules); every clinical read/write goes through /api/v1/clinical.
export default function DoctorWorkspace() {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [openId, setOpenId]     = useState(null); // consultation id
  const [starting, setStarting] = useState(null); // appointment id / patient id being started
  const [q, setQ]               = useState('');
  const [results, setResults]   = useState([]);
  const [, tick]                = useState(0);

  useEffect(() => {
    const qy = query(collection(db, 'appointments'), where('date', '==', todayStr()));
    return onSnapshot(qy,
      snap => { setAppointments(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); },
      () => { setError('Failed to load today\'s patients'); setLoading(false); });
  }, []);

  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    let cancelled = false;
    const t = setTimeout(() => {
      staffApi('get', `/patients?q=${encodeURIComponent(q.trim())}`)
        .then(r => { if (!cancelled) setResults(r.data); })
        .catch(() => { if (!cancelled) setResults([]); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q]);

  const start = async (body, key) => {
    setStarting(key); setError(null);
    try {
      const { data } = await clinicalApi('post', '/consultations', body);
      setOpenId(data.id);
      setQ(''); setResults([]);
    } catch (e) {
      setError(e.message);
    } finally {
      setStarting(null);
    }
  };

  const byTime = (a, b) => (a.time || '').localeCompare(b.time || '');
  const inProgress = appointments.filter(a => a.status === 'in_consultation').sort(byTime);
  const waiting    = appointments.filter(a => a.status === 'arrived').sort((a, b) => (a.arrived_at || '').localeCompare(b.arrived_at || ''));
  const expected   = appointments.filter(a => a.status === 'confirmed').sort(byTime);
  const seen       = appointments.filter(a => a.status === 'completed').sort(byTime).reverse();

  return (
    <>
      <style>{CSS}</style>
      <div className="dw">
        <aside className="dw-side">
          <div className="dw-search">
            <Search size={13} style={{ position: 'absolute', left: 22, top: 22, color: '#9ca3af' }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find any patient…" />
          </div>
          <div className="dw-side-scroll">
            {results.length > 0 && (
              <>
                <div className="dw-group"><span>Search results</span></div>
                {results.map(p => (
                  <QueueItem key={p.id} apt={{ patient_name: p.name || 'No name on file' }}
                    meta={`${p.phone} · ${p.id}`}
                    action={<button className="dw-start" disabled={!p.name || starting === p.id}
                      title={p.name ? 'Start a consultation (adds them to today as a walk-in)' : 'Ask reception to add a name first'}
                      onClick={e => { e.stopPropagation(); start({ patient_id: p.id }, p.id); }}>
                      {starting === p.id ? <Loader2 size={11} className="spinner" /> : <Play size={11} />} Start</button>} />
                ))}
              </>
            )}

            {error && <div style={{ margin: 12, fontSize: 12, color: '#b91c1c', display: 'flex', gap: 6 }}><AlertCircle size={13} />{error}</div>}
            {loading ? <div style={{ padding: 20, textAlign: 'center' }}><Loader2 size={18} className="spinner" color="#9ca3af" /></div> : (
              <>
                <div className="dw-group"><span>With you</span><span>{inProgress.length}</span></div>
                {inProgress.length === 0 && <div className="dw-empty-small">Nobody in consultation</div>}
                {inProgress.map(a => (
                  <QueueItem key={a.id} apt={a} active={a.consultation_id === openId}
                    onClick={() => a.consultation_id && setOpenId(a.consultation_id)}
                    meta={<><Stethoscope size={10} /> in consultation</>} />
                ))}

                <div className="dw-group"><span>Waiting room</span><span>{waiting.length}</span></div>
                {waiting.length === 0 && <div className="dw-empty-small">Nobody waiting</div>}
                {waiting.map((a, i) => (
                  <QueueItem key={a.id} apt={a}
                    meta={<>#{i + 1} · waiting {waitMins(a.arrived_at)} min{(a.reason_for_visit || a.reason) ? ` · ${a.reason_for_visit || a.reason}` : ''}</>}
                    action={<button className="dw-start" disabled={starting === a.id}
                      onClick={e => { e.stopPropagation(); start({ appointment_id: a.id }, a.id); }}>
                      {starting === a.id ? <Loader2 size={11} className="spinner" /> : <Play size={11} />} Start</button>} />
                ))}

                <div className="dw-group"><span>Expected</span><span>{expected.length}</span></div>
                {expected.length === 0 && <div className="dw-empty-small">No more bookings today</div>}
                {expected.map(a => (
                  <QueueItem key={a.id} apt={a}
                    meta={<><Clock size={10} /> {a.time} · not checked in</>}
                    action={<button className="dw-start" style={{ background: '#6b7280' }} disabled={starting === a.id}
                      title="Patient is here but reception hasn't checked them in"
                      onClick={e => { e.stopPropagation(); start({ appointment_id: a.id }, a.id); }}>
                      <Play size={11} /> Start</button>} />
                ))}

                <div className="dw-group"><span>Seen today</span><span>{seen.length}</span></div>
                {seen.length === 0 && <div className="dw-empty-small">Nobody yet</div>}
                {seen.map(a => (
                  <QueueItem key={a.id} apt={a} active={a.consultation_id === openId}
                    onClick={() => a.consultation_id && setOpenId(a.consultation_id)}
                    meta={<><CheckCircle2 size={10} /> {a.time}</>} />
                ))}
              </>
            )}
          </div>
        </aside>

        <main className="dw-main">
          {openId
            ? <ConsultationEditor key={openId} consultationId={openId} onClosed={() => setOpenId(null)} />
            : <div className="dw-placeholder">
                <FileText size={32} color="#d1d5db" />
                <div>Start a consultation from the waiting room,<br />or search for any patient.</div>
              </div>}
        </main>
      </div>
    </>
  );
}
