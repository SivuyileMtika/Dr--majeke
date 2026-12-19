import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import 'bootstrap/dist/css/bootstrap.min.css';
import { auth } from './firebase';
import DoctorDashboard from './pages/DoctorDashboard';
import DoctorWorkspace from './pages/DoctorWorkspace';
import Login from './pages/Login';
import { DEMO, getDemoRole, setDemoRole } from './demo';
import AppHeader from './components/AppHeader';

// The dashboard role comes from the account's custom claims (assigned with
// server/scripts/set-staff-role.js). The server and Firestore rules enforce
// it independently; this only decides what to show.
async function roleOf(user) {
  const { claims } = await user.getIdTokenResult(true);
  if (claims.doctor === true) return 'doctor';
  if (claims.admin === true) return 'admin';
  return null;
}

function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking, null = signed out
  const [role, setRole] = useState(undefined); // undefined = still checking, null = no staff role

  useEffect(() => {
    if (DEMO) {
      setUser({ email: 'Demo · sample data' });
      setRole(getDemoRole());
      return undefined;
    }
    return onAuthStateChanged(auth, async u => {
      setRole(undefined);
      setUser(u);
      if (u) setRole(await roleOf(u).catch(() => null));
    });
  }, []);

  // The doctor can also run reception: a header switch flips between their
  // consultation workspace and the front desk screen.
  const [doctorView, setDoctorView] = useState(() => localStorage.getItem('doctorView') || 'consult');
  const switchDoctorView = v => { localStorage.setItem('doctorView', v); setDoctorView(v); };

  const switchDemoRole = r => { setDemoRole(r); setRole(r); };

  if (user === undefined || (user && role === undefined)) {
    return <div className="p-4 text-center">Loading…</div>;
  }

  if (!user) {
    return <Login />;
  }

  const topBar = (
    <AppHeader role={role}>
      {role === 'doctor' && (
        <div className="ah-tabs" style={{ marginLeft: 0 }}>
          <button className={`ah-tab${doctorView === 'consult' ? ' active' : ''}`} onClick={() => switchDoctorView('consult')}>Consultations</button>
          <button className={`ah-tab${doctorView === 'reception' ? ' active' : ''}`} onClick={() => switchDoctorView('reception')}>Reception</button>
        </div>
      )}
      <span className="ah-muted">{user.email}</span>
      {DEMO ? (
        <div className="ah-tabs" style={{ marginLeft: 0 }} title="Demo only: switch roles">
          <button className={`ah-tab${role === 'admin' ? ' active' : ''}`} onClick={() => switchDemoRole('admin')}>Reception</button>
          <button className={`ah-tab${role === 'doctor' ? ' active' : ''}`} onClick={() => switchDemoRole('doctor')}>Doctor</button>
        </div>
      ) : (
        <button className="ah-btn" onClick={() => signOut(auth)}>Log out</button>
      )}
    </AppHeader>
  );

  if (!role) {
    return (
      <>
        {topBar}
        <div className="p-4 text-center text-muted">
          This account doesn&apos;t have access to the practice dashboard yet. Ask the practice administrator to assign you a role.
        </div>
      </>
    );
  }

  return (
    <div className="app-shell">
      {topBar}
      <div className="app-page">
        {role === 'doctor' && doctorView === 'consult'
          ? <DoctorWorkspace />
          : <DoctorDashboard role="admin" />}
      </div>
    </div>
  );
}

export default App;
