import { useEffect, useState } from 'react';
import ConceptSearch from './ConceptSearch.jsx';
import TerminologyAdmin from './TerminologyAdmin.jsx';
import FormImport from './FormImport.jsx';
import Patients from './Patients.jsx';
import Export from './Export.jsx';
import TwoStep from './TwoStep.jsx';
import SignIn from './SignIn.jsx';
import AccessAdmin from './AccessAdmin.jsx';
import Emergency from './Emergency.jsx';
import Reports from './Reports.jsx';
import DataAdmin from './DataAdmin.jsx';
import FacilityAdmin from './FacilityAdmin.jsx';

export default function App() {
  const [health, setHealth] = useState('checking');

  const [user, setUser] = useState(null);
  const [off, setOff] = useState([]);
  const [denied, setDenied] = useState([]);
  // switched-off modules and denied areas are hidden; the API refuses them in any case
  const loadMe = () => fetch('/api/auth/me')
    .then((res) => (res.ok ? res.json() : null))
    .then((body) => { if (body) { setUser(body.user);
      setDenied(body.denied);
      setOff([...body.off, ...body.denied.filter((d) => !d.openUntil).map((d) => d.area)]); } })
    .catch(() => {});

  useEffect(() => {
    loadMe();
  }, []);

  const signOut = () => fetch('/api/auth/logout', { method: 'POST' }).finally(() => setUser(null));

  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.status))))
      .then((body) => setHealth(`API ${body.status}, database ${body.db}`))
      .catch(() => setHealth('API not reachable'));
  }, []);

  return (
    <>
      <header className="app-bar">
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M4 17h6l3-7 5 13 3-6h7" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h1>Vibe Rounds EMR</h1>
        <span className="demo-note">Demo data only. Not for clinical use.</span>
        <span className="status">{health}</span>
        {user && <span className="who">{user.username} ({user.role}) <button type="button" onClick={signOut}>Sign out</button></span>}
      </header>
      <main>
        {user ? (
          <>
            {!user.mfaOn && <TwoStep onDone={loadMe} />}
            {denied.length > 0 && <Emergency denied={denied} onChange={loadMe} />}
            <Patients role={user.role} username={user.username} off={off} />
            <ConceptSearch />
            {['admin', 'doctor'].includes(user.role) && !off.includes('export') && <Export />}
            {['admin', 'doctor'].includes(user.role) && !off.includes('reports') && <Reports />}
            {user.role === 'admin' && <><FacilityAdmin onChange={loadMe} /><AccessAdmin /><DataAdmin /><FormImport /><TerminologyAdmin /></>}
          </>
        ) : <SignIn onUser={loadMe} />}
      </main>
    </>
  );
}
