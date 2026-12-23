import { useState } from 'react';
import { api } from './api.js';

export default function BedSetup({ wards, onChange }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const run = async (path, body) => {
    setError('');
    try { await api(path, body); setName(''); await onChange(); } catch (e) { setError(e.message); }
  };
  const addBed = (id) => {
    const label = window.prompt('Bed label');
    if (label) run(`/wards/${id}/beds`, { label });
  };
  return (
    <div>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); run('/wards', { name }); }}>
        <label>New ward <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} required /></label>
        <button>Add ward</button>
      </form>
      <ul>
        {wards.map((w) => (
          <li key={w.id}>{w.name}: {w.beds.map((b) => b.label).join(', ') || 'no beds'}
            <button type="button" onClick={() => addBed(w.id)}>Add bed</button></li>
        ))}
      </ul>
    </div>
  );
}
