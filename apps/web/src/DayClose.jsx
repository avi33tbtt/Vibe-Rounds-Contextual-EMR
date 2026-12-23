import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const list = (rows) => rows.map((r) => `${r.method} ${r.amount}`).join(', ') || 'nothing';

export default function DayClose() {
  const [day, setDay] = useState({ open: [], closes: [] });
  const [countedCash, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => api('/billing/day').then(setDay).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const close = async (e) => {
    e.preventDefault();
    setError('');
    try { await api('/billing/day/close', { countedCash, note }); setCounted(''); setNote(''); } catch (err) { setError(err.message); }
    await load();
  };

  return (
    <div>
      <h3>Day close</h3>
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={load}>Refresh</button>
      <p>Since the last close: {list(day.open)}</p>
      <form onSubmit={close}>
        <label>Counted cash <input type="number" min="0" step="0.01" value={countedCash} onChange={(e) => setCounted(e.target.value)} required /></label>
        <label>Note <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
        <button>Close the day</button>
      </form>
      <ul>
        {day.closes.map((c) => (
          <li key={c.id}>{new Date(c.closedAt).toLocaleString()}, {c.closedBy}: {list(c.expected)}; counted {c.countedCash}, difference {c.difference} {c.note}</li>
        ))}
      </ul>
    </div>
  );
}
