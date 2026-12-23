import { useEffect, useState } from 'react';
import ConceptSearch from './ConceptSearch.jsx';
import TerminologyAdmin from './TerminologyAdmin.jsx';
import FormImport from './FormImport.jsx';
import Patients from './Patients.jsx';
import Export from './Export.jsx';
import SignIn from './SignIn.jsx';

export default function App() {
  const [health, setHealth] = useState('checking');

  const [user, setUser] = useState(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => body && setUser(body.user))
      .catch(() => {});
  }, []);

  const signOut = () => fetch('/api/auth/logout', { method: 'POST' }).finally(() => setUser(null));

  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.status))))
      .then((body) => setHealth(`API ${body.status}, database ${body.db}`))
      .catch(() => setHealth('API not reachable'));
  }, []);

  return (
    <main>
      <h1>Vibe Rounds EMR</h1>
      <p>Demo data only. Not for clinical use.</p>
      <p>{health}</p>
      {user ? (
        <>
          <p>{user.username} ({user.role}) <button type="button" onClick={signOut}>Sign out</button></p>
          <Patients role={user.role} username={user.username} />
          <ConceptSearch />
          {['admin', 'doctor'].includes(user.role) && <Export />}
          {user.role === 'admin' && <><FormImport /><TerminologyAdmin /></>}
        </>
      ) : <SignIn onUser={setUser} />}
    </main>
  );
}
