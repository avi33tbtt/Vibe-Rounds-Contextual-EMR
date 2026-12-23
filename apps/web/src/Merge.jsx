import { useState } from 'react';
import { api } from './api.js';

const empty = { from: '', into: '', reason: '' };

// finds each side by its exact facility number, so the wrong person is not picked from a list by name
async function byNumber(mrn) {
  const { patients } = await api(`/patients?q=${encodeURIComponent(mrn)}`);
  const found = patients.find((p) => p.mrn.toLowerCase() === mrn.trim().toLowerCase());
  if (!found) throw new Error(`No patient has the number ${mrn}.`);
  return found;
}

export default function Merge() {
  const [form, setForm] = useState(empty);
  const [merges, setMerges] = useState(null);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const load = async () => setMerges((await api('/merges')).merges);
  const run = async (work) => {
    setError('');
    try { await work(); await load(); } catch (err) { setError(err.message); }
  };
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const [source, target] = [await byNumber(form.from), await byNumber(form.into)];
      if (!window.confirm(`Move all records of ${source.name} (${source.mrn}) into ${target.name} (${target.mrn})?`)) return;
      await api('/merges', { sourceId: source.id, targetId: target.id, reason: form.reason });
      setForm(empty);
    });
  };

  return (
    <details onToggle={(e) => e.target.open && run(async () => {})}>
      <summary>Merge duplicate records</summary>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={submit}>
        <label>Duplicate number <input value={form.from} onChange={set('from')} required /></label>
        <label>Keep number <input value={form.into} onChange={set('into')} required /></label>
        <label>Reason <input value={form.reason} onChange={set('reason')} required /></label>
        <button>Merge</button>
      </form>
      <ul>
        {(merges || []).map((m) => (
          <li key={m.id}>
            {m.sourceName} ({m.sourceMrn}) into {m.targetName} ({m.targetMrn}): {m.reason}, by {m.mergedBy}
            {m.undoneAt ? ' (undone)' : <button type="button" onClick={() => run(() => api(`/merges/${m.id}/undo`, {}))}>Undo</button>}
          </li>
        ))}
      </ul>
    </details>
  );
}
