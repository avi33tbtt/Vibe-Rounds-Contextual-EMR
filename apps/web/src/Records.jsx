import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { KINDS, summary } from './record-kinds.js';
import ConceptPicker from './ConceptPicker.jsx';

function Kind({ patientId, name, canWrite }) {
  const { title, inputs } = KINDS[name];
  const path = `/patients/${patientId}/records/${name}`;
  const [records, setRecords] = useState([]);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');

  const refresh = useCallback(() => api(path).then((b) => setRecords(b.records)).catch((e) => setError(e.message)), [path]);
  useEffect(() => { refresh(); }, [refresh]);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(path, form);
      setForm({});
      await refresh();
    } catch (err) { setError(err.message); }
  };

  return (
    <section>
      <h4>{title}</h4>
      {error && <p role="alert">{error}</p>}
      <ul>{records.map((r) => <li key={r.id}>{summary(r.resource)}</li>)}</ul>
      {canWrite && (
        <form onSubmit={add} aria-label={`Add to ${title}`}>
          {inputs.map(([key, label, type, options]) => {
            const set = (v) => setForm({ ...form, [key]: v });
            if (type === 'concept') return <ConceptPicker key={key} label={label} value={form[key]} onChange={set} />;
            return (
              <label key={key}>{label} {type === 'select'
                ? <select value={form[key] || options[0]} onChange={(e) => set(e.target.value)}>{options.map((o) => <option key={o}>{o}</option>)}</select>
                : <input type={type} value={form[key] || ''} onChange={(e) => set(e.target.value)} />}
              </label>
            );
          })}
          <button>Save</button>
        </form>
      )}
    </section>
  );
}

export default function Records({ patientId, role }) {
  return Object.entries(KINDS).map(([name, kind]) => (
    <Kind key={`${patientId}|${name}`} name={name} patientId={patientId} canWrite={kind.roles.includes(role)} />
  ));
}
