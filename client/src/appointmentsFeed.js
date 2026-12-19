import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { DEMO } from './demo';
import { API_BASE } from './api';
import { getAuthHeader } from './authHeader';

// Live appointments for the dashboard: { date } limits to one day, else
// everything newest-first. Calls onData(list) on every change and returns
// an unsubscribe function. Normally a Firestore listener (the doctor/admin
// claim grants read access); in demo mode it polls the demo API instead.
export function subscribeAppointments({ date } = {}, onData, onError) {
  if (DEMO) {
    let stopped = false;
    const poll = async () => {
      try {
        const headers = await getAuthHeader();
        const res = await fetch(`${API_BASE}/demo/appointments${date ? `?date=${date}` : ''}`, { headers });
        const body = await res.json();
        if (!stopped) body.success ? onData(body.data) : onError?.(new Error(body.error));
      } catch (e) {
        if (!stopped) onError?.(e);
      }
    };
    poll();
    const t = setInterval(poll, 2000);
    return () => { stopped = true; clearInterval(t); };
  }

  const q = date
    ? query(collection(db, 'appointments'), where('date', '==', date))
    : query(collection(db, 'appointments'), orderBy('created_at', 'desc'));
  return onSnapshot(q, snap => onData(snap.docs.map(d => ({ id: d.id, ...d.data() }))), onError);
}
