import { useEffect, useState } from 'react';
import ConceptSearch from './ConceptSearch.jsx';
import TerminologyAdmin from './TerminologyAdmin.jsx';

export default function App() {
  const [health, setHealth] = useState('checking');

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
      <ConceptSearch />
      <TerminologyAdmin />
    </main>
  );
}
