import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Hours({ doctorId, onChange }) {
  const path = `/appointments/doctors/${doctorId}/schedule`;
  const [hours, setHours] = useState([]);
  const [form, setForm] = useState({ weekday: 0, start: '09:00', end: '13:00', slotMinutes: 15 });
  const [error, setError] = useState('');
  const load = useCallback(() => api(path).then((b) => setHours(b.schedule)).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  const set = (key, as = String) => (e) => setForm({ ...form, [key]: as(e.target.value) });
  const run = async (work) => {
    setError('');
    try { await work(); onChange(); } catch (e) { setError(e.message); }
    await load();
  };

  return (
    <details>
      <summary>Weekly hours</summary>
      {error && <p role="alert">{error}</p>}
      <ul>
        {hours.map((h) => (
          <li key={h.id}>{DAYS[h.weekday]} {h.start} to {h.end}, {h.slotMinutes} min <button type="button" onClick={() => run(() => api(`${path}/${h.id}/remove`, {}))}>Remove</button></li>
        ))}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); run(() => api(path, form)); }}>
        <label>Day <select value={form.weekday} onChange={set('weekday', Number)}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
        <label>From <input type="time" value={form.start} onChange={set('start')} required /></label>
        <label>To <input type="time" value={form.end} onChange={set('end')} required /></label>
        <label>Slot minutes <input type="number" min="5" max="120" value={form.slotMinutes} onChange={set('slotMinutes', Number)} required /></label>
        <button>Add hours</button>
      </form>
    </details>
  );
}
