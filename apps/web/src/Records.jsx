import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { KINDS, summary } from './record-kinds.js';
import ConceptPicker from './ConceptPicker.jsx';

function Kind({ patientId, name, canWrite, onChange }) {
  const { title, inputs } = KINDS[name];
  const path = `/patients/${patientId}/records/${name}`;
  const [records, setRecords] = useState([]);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');

  const refresh = useCallback(() => api(path).then((b) => setRecords(b.records)).catch((e) => setError(e.message)), [path]);
  useEffect(() => { refresh(); }, [refresh]);

  const [fixing, setFixing] = useState(null);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(fixing ? `${path}/${fixing}/correct` : path, form);
      setFixing(null);
      setForm({});
      onChange();
      await refresh();
    } catch (err) { setError(err.message); }
  };

  const markError = async (id) => {
    const reason = window.prompt('Why was this entered in error?');
    if (!reason) return;
    setError('');
    try {
      await api(`${path}/${id}/entered-in-error`, { reason });
      onChange();
      await refresh();
    } catch (err) { setError(err.message); }
  };

  return (
    <section>
      <h4>{title}</h4>
      {error && <p role="alert">{error}</p>}
      <ul>
        {records.map((r) => {
          const wrong = r.resource.status === 'entered-in-error' || r.resource.verificationStatus?.coding?.[0]?.code === 'entered-in-error';
          return (
            <li key={r.id}>
              {wrong ? <><s>{summary(r.resource)}</s> entered in error</> : summary(r.resource)}
              {canWrite && !wrong && (
                <>
                  <button type="button" onClick={() => { setFixing(r.id); setForm({}); }}>Correct</button>
                  <button type="button" onClick={() => markError(r.id)}>Entered in error</button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {canWrite && (
        <form onSubmit={add} aria-label={`Add to ${title}`}>
          {fixing && (
            <p>
              Correcting a record. Blank fields keep the old value.
              <label>Reason <input value={form.reason || ''} onChange={(e) => setForm({ ...form, reason: e.target.value })} required /></label>
              <button type="button" onClick={() => { setFixing(null); setForm({}); }}>Cancel</button>
            </p>
          )}
          {inputs.map(([key, label, type, options]) => {
            const set = (v) => setForm({ ...form, [key]: v });
            if (type === 'concept') return <ConceptPicker key={key} label={label} value={form[key]} onChange={set} required={!fixing} />;
            return (
              <label key={key}>{label} {type === 'select'
                ? <select value={form[key] ?? (fixing ? '' : options[0])} onChange={(e) => set(e.target.value)}>
                  {fixing && !options.includes('') && <option value="">keep</option>}
                  {options.map((o) => <option key={o}>{o}</option>)}
                </select>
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

export default function Records({ patientId, role, onChange }) {
  return Object.entries(KINDS).map(([name, kind]) => (
    <Kind key={`${patientId}|${name}`} name={name} patientId={patientId} canWrite={kind.roles.includes(role)} onChange={onChange} />
  ));
}
