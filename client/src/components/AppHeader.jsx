import React from 'react';
import { Stethoscope } from 'lucide-react';

// The one header bar every dashboard page shares (front desk and doctor),
// in the dashboard's own style. App wraps header + page in .app-shell
// (full-height flex column), so pages fill the rest with flex: 1 whatever
// height the header ends up (it wraps to two rows on a phone).

const CSS = `
  .app-shell { display: flex; flex-direction: column; height: 100vh; height: 100dvh; overflow: hidden; }
  .app-page  { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .ah {
    background: #fff; border-bottom: 1px solid #e5e7eb; min-height: 53px; flex-shrink: 0;
    padding: 8px 24px; display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 13px;
  }
  .ah-brand { display: flex; align-items: center; gap: 9px; white-space: nowrap; }
  .ah-name  { font-weight: 700; font-size: 15px; color: #111827; }
  .ah-sub   { color: #9ca3af; font-size: 13px; }
  .ah-tabs  { display: flex; border: 1px solid #d1d5db; border-radius: 5px; overflow: hidden; margin-left: 12px; }
  .ah-tab {
    padding: 5px 14px; font-size: 12px; font-weight: 500; color: #6b7280;
    background: #fff; border: none; cursor: pointer; white-space: nowrap;
  }
  .ah-tab + .ah-tab { border-left: 1px solid #d1d5db; }
  .ah-tab:hover  { background: #f9fafb; color: #374151; }
  .ah-tab.active { background: #111827; color: #fff; font-weight: 600; }
  .ah-right { margin-left: auto; display: flex; align-items: center; gap: 10px; }
  .ah-role  { font-size: 11px; font-weight: 600; color: #6b7280; background: #f3f4f6; border-radius: 4px; padding: 2px 8px; }
  .ah-muted { font-size: 12px; color: #6b7280; white-space: nowrap; }
  .ah-btn {
    background: none; border: 1px solid #d1d5db; border-radius: 5px; padding: 5px 12px;
    font-size: 12px; font-weight: 500; color: #6b7280; cursor: pointer;
  }
  .ah-btn:hover { border-color: #9ca3af; color: #374151; }
  @media (max-width: 760px) {
    .ah { padding: 8px 12px; gap: 8px 10px; }
    .ah-sub, .ah-muted, .ah-role { display: none; }
    /* Page tabs drop to their own full-width row under the brand. */
    .ah-tabs.ah-nav { order: 3; flex: 1 1 100%; margin-left: 0; }
    .ah-nav .ah-tab { flex: 1; padding: 7px 8px; }
  }
`;

export default function AppHeader({ role, tabs, activeTab, onTab, children }) {
  const today = new Date().toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <>
      <style>{CSS}</style>
      <header className="ah">
        <div className="ah-brand">
          <Stethoscope size={18} color="#2563eb" />
          <span className="ah-name">Dr. SG Majeke</span>
          <span className="ah-sub">· General Practitioner</span>
        </div>
        {tabs && (
          <div className="ah-tabs ah-nav">
            {tabs.map(t => (
              <button key={t.key} className={`ah-tab${activeTab === t.key ? ' active' : ''}`} onClick={() => onTab(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
        )}
        <div className="ah-right">
          {role && <span className="ah-role">{role === 'doctor' ? 'Doctor' : 'Front desk'}</span>}
          <span className="ah-muted">{today}</span>
          {children}
        </div>
      </header>
    </>
  );
}
