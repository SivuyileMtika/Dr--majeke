// Local demo mode (REACT_APP_DEMO=true, see server/scripts/demo-server.js):
// no Firebase login — the viewer picks a role, and the demo API accepts a
// fixed token per role. Compiled out of normal builds (the env var is
// inlined at build time).
export const DEMO = process.env.REACT_APP_DEMO === 'true';

const KEY = 'demoRole';
export function getDemoRole() {
  // ?as=doctor / ?as=admin in the URL wins (handy for sharing a link).
  const fromUrl = new URLSearchParams(window.location.search).get('as');
  if (fromUrl === 'doctor' || fromUrl === 'admin') return fromUrl;
  try { return localStorage.getItem(KEY) || 'admin'; } catch { return 'admin'; }
}
export function setDemoRole(role) {
  try { localStorage.setItem(KEY, role); } catch { /* private mode: falls back to admin */ }
}
