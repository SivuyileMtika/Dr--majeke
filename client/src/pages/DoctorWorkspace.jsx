import React, { useEffect, useState } from 'react';
import { Loader2, Play, Stethoscope, FileText, CheckCircle2, AlertCircle, ChevronLeft } from 'lucide-react';
import { subscribeAppointments } from '../appointmentsFeed';
import { clinicalApi } from '../api';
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
  /* Fills .app-page under the shared AppHeader. */
  .dw { display: flex; flex: 1; min-height: 0; }
  .dw-back { display: none; }
  .dw-side { width: 290px; flex-shrink: 0; background: #fff; border-right: 1px solid #e5e7eb; display: flex; flex-direction: column; }
  .dw-side-scroll { flex: 1; overflow-y: auto; }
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
  /* Phones: one pane at a time — the patient list, or the open
     consultation with a Back button. */
  @media (max-width: 760px) {
    .dw-side { width: 100%; border-right: none; }
    .dw.has-open .dw-side { display: none; }
    .dw:not(.has-open) .dw-main { display: none; }
    .dw-back {
      display: flex; align-items: center; gap: 6px; background: #fff; border: none; border-bottom: 1px solid #e5e7eb;
      padding: 10px 16px; font-size: 13px; font-weight: 600; color: #2563eb; cursor: pointer; flex-shrink: 0;
    }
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

// The doctor's page — the doctor's only page. Lists the patients reception
// has sent through (status `ready`, in the order they were sent), who's
// with the doctor now, and who's been seen today; the open consultation
// sits on the right. Reads today's appointments live (doctor claim, see
// firestore.rules); every clinical read/write goes through /api/v1/clinical.
export default function DoctorWorkspace() {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [openId, setOpenId]     = useState(null); // consultation id
  const [starting, setStarting] = useState(null); // appointment id being started
  const [, tick]                = useState(0);

  useEffect(() => {
    return subscribeAppointments({ date: todayStr() },
      list => { setAppointments(list); setLoading(false); },
      () => { setError('Failed to load today\'s patients'); setLoading(false); });
  }, []);

  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(t); }, []);

  const start = async apt => {
    setStarting(apt.id); setError(null);
    try {
      const { data } = await clinicalApi('post', '/consultations', { appointment_id: apt.id });
      setOpenId(data.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setStarting(null);
    }
  };

  const byTime = (a, b) => (a.time || '').localeCompare(b.time || '');
  const ready      = appointments.filter(a => a.status === 'ready').sort((a, b) => (a.assigned_at || '').localeCompare(b.assigned_at || ''));
  const inProgress = appointments.filter(a => a.status === 'in_consultation').sort(byTime);
  const seen       = appointments.filter(a => a.status === 'completed').sort(byTime).reverse();

  return (
    <>
      <style>{CSS}</style>
      <div className={`dw${openId ? ' has-open' : ''}`}>
        <aside className="dw-side">
          <div className="dw-side-scroll">
            {error && <div style={{ margin: 12, fontSize: 12, color: '#b91c1c', display: 'flex', gap: 6 }}><AlertCircle size={13} />{error}</div>}
            {loading ? <div style={{ padding: 20, textAlign: 'center' }}><Loader2 size={18} className="spinner" color="#9ca3af" /></div> : (
              <>
                <div className="dw-group"><span>Ready for you</span><span>{ready.length}</span></div>
                {ready.length === 0 && <div className="dw-empty-small">Reception will send patients here when it's their turn.</div>}
                {ready.map((a, i) => (
                  <QueueItem key={a.id} apt={a}
                    meta={<>#{i + 1} · sent {waitMins(a.assigned_at)} min ago{(a.reason_for_visit || a.reason) ? ` · ${a.reason_for_visit || a.reason}` : ''}</>}
                    action={<button className="dw-start" disabled={starting === a.id}
                      onClick={e => { e.stopPropagation(); start(a); }}>
                      {starting === a.id ? <Loader2 size={11} className="spinner" /> : <Play size={11} />} Start</button>} />
                ))}

                <div className="dw-group"><span>With you</span><span>{inProgress.length}</span></div>
                {inProgress.length === 0 && <div className="dw-empty-small">Nobody in consultation</div>}
                {inProgress.map(a => (
                  <QueueItem key={a.id} apt={a} active={a.consultation_id === openId}
                    onClick={() => a.consultation_id && setOpenId(a.consultation_id)}
                    meta={<><Stethoscope size={10} /> in consultation</>} />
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
          {openId && <button className="dw-back" onClick={() => setOpenId(null)}><ChevronLeft size={15} /> All patients</button>}
          {openId
            ? <ConsultationEditor key={openId} consultationId={openId} onClosed={() => setOpenId(null)} />
            : <div className="dw-placeholder">
                <FileText size={32} color="#d1d5db" />
                <div>Click <strong>Start</strong> on a patient reception has sent to you.</div>
              </div>}
        </main>
      </div>
    </>
  );
}
