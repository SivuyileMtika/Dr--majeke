import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import 'bootstrap/dist/css/bootstrap.min.css';
import { auth } from './firebase';
import DoctorDashboard from './pages/DoctorDashboard';
import DoctorWorkspace from './pages/DoctorWorkspace';
import Login from './pages/Login';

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
  const [doctorTab, setDoctorTab] = useState('consultations');

  useEffect(() => onAuthStateChanged(auth, async u => {
    setRole(undefined);
    setUser(u);
    if (u) setRole(await roleOf(u).catch(() => null));
  }), []);

  if (user === undefined || (user && role === undefined)) {
    return <div className="p-4 text-center">Loading…</div>;
  }

  if (!user) {
    return <Login />;
  }

  const topBar = (
    <div className="d-flex align-items-center p-2 border-bottom bg-white">
      {role === 'doctor' && (
        <div className="btn-group btn-group-sm me-auto">
          <button className={`btn ${doctorTab === 'consultations' ? 'btn-dark' : 'btn-outline-secondary'}`} onClick={() => setDoctorTab('consultations')}>
            Consultations
          </button>
          <button className={`btn ${doctorTab === 'appointments' ? 'btn-dark' : 'btn-outline-secondary'}`} onClick={() => setDoctorTab('appointments')}>
            Appointments
          </button>
        </div>
      )}
      <span className="text-muted small me-3 ms-auto align-self-center">{user.email}</span>
      <button className="btn btn-sm btn-outline-secondary" onClick={() => signOut(auth)}>
        Log out
      </button>
    </div>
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
    <>
      {topBar}
      {role === 'doctor' && doctorTab === 'consultations'
        ? <DoctorWorkspace />
        : <DoctorDashboard role={role} />}
    </>
  );
}

export default App;
