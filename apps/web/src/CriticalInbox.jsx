import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export default function CriticalInbox({ role, onOpen }) {
  const [alerts, setAlerts] = useState([]);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/critical').then((b) => { setAlerts(b.alerts); setError(''); }).catch((e) => setError(e.message)), []);
  // results arrive from other people's screens, so look again every half minute
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  const acknowledge = async (id) => {
    const action = window.prompt('What was done about this result?');
    if (!action) return;
    try { await api(`/critical/${id}/acknowledge`, { action }); } catch (e) { setError(e.message); }
    await load();
  };

  return (
    <section aria-label="Critical results" className={alerts.length ? 'critical-open' : ''}>
      <h2>Critical results ({alerts.length})</h2>
      {error && <p role="alert">{error}</p>}
      <ul>
        {alerts.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => onOpen(a.patientId)}>{a.name}</button> {a.mrn}: {a.display}{' '}
            <strong>{a.value} {a.unit}</strong> ({a.state}), ordered by {a.orderedBy}
            {role === 'doctor' && <button type="button" onClick={() => acknowledge(a.id)}>Acknowledge</button>}
          </li>
        ))}
      </ul>
      {!alerts.length && !error && <p>Nothing waiting.</p>}
    </section>
  );
}
