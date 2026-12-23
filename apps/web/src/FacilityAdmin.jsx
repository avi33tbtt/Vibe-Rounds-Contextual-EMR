import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export default function FacilityAdmin({ onChange }) {
  const [facility, setFacility] = useState(null);
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => api('/facility').then((f) => { setFacility(f); setName(f.name); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const send = async (path, body) => {
    setError('');
    try { await api(path, body); await load(); onChange(); return true; } catch (err) { setError(err.message); return false; }
  };

  return (
    <section>
      <h2>Facility</h2>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); send('/facility', { name }); }}>
        <label>Name <input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} required /></label>
        <button>Save name</button>
      </form>
      <fieldset>
        <legend>Modules</legend>
        {facility?.modules.map((m) => (
          <label key={m.name}><input type="checkbox" checked={m.on} onChange={() => send('/facility/modules', { module: m.name, on: !m.on })} /> {m.name}</label>
        ))}
      </fieldset>
      <ul>
        {facility?.departments.map((d) => (
          <li key={d.id}>{d.name}{!d.active && ' (closed)'} <button type="button" onClick={() => send(`/facility/departments/${d.id}`, { active: !d.active })}>{d.active ? 'Close' : 'Reopen'}</button></li>
        ))}
      </ul>
      <form onSubmit={async (e) => { e.preventDefault(); if (await send('/facility/departments', { name: department })) setDepartment(''); }}>
        <label>New department <input value={department} maxLength={100} onChange={(e) => setDepartment(e.target.value)} required /></label>
        <button>Add</button>
      </form>
    </section>
  );
}
