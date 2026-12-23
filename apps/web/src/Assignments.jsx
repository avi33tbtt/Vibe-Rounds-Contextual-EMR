import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export default function Assignments({ patientId, canWrite }) {
  const path = `/patients/${patientId}/assignments`;
  const [list, setList] = useState([]);
  const [forms, setForms] = useState([]);
  const [form, setForm] = useState(null);
  const [picked, setPicked] = useState([]);
  const [plan, setPlan] = useState({ frequency: 'daily', start: '', end: '' });
  const [error, setError] = useState('');

  const fail = (e) => setError(e.message);
  const refresh = useCallback(() => api(path).then((b) => setList(b.assignments)).catch((e) => setError(e.message)), [path]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { api('/forms').then((b) => setForms(b.forms.filter((f) => f.status !== 'retired'))).catch(fail); }, []);

  const choose = (f) => {
    setForm(null);
    setPicked([]);
    if (f) api(`/forms/${encodeURIComponent(f.formId)}/${encodeURIComponent(f.version)}`).then((b) => setForm(b.form), fail);
  };
  const fields = form ? form.sections.flatMap((s) => s.fields).filter((f) => f.audience?.includes('phr') && !f.calculate) : [];
  const assign = (e) => {
    e.preventDefault();
    setError('');
    api(path, { formId: form.id, version: form.version, fieldIds: picked, ...plan }).then(() => { setPicked([]); refresh(); }, fail);
  };
  const stop = (id) => api(`${path}/${id}/stop`, {}).then(refresh, fail);
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const set = (key) => (e) => setPlan({ ...plan, [key]: e.target.value });

  return (
    <section>
      <h4>Asked of the patient</h4>
      {error && <p role="alert">{error}</p>}
      <ul>{list.map((a) => (
        <li key={a.id}>{a.label}, {a.frequency}, from {a.start}{a.end ? ` to ${a.end}` : ''}
          {a.stoppedAt ? ' (stopped)' : canWrite && <button type="button" onClick={() => stop(a.id)}>Stop</button>}</li>
      ))}</ul>
      {canWrite && (
        <form onSubmit={assign} aria-label="Assign fields">
          <label>Form <select defaultValue="" onChange={(e) => choose(forms[e.target.value])}>
            <option value="">choose</option>
            {forms.map((f, i) => <option key={`${f.formId}|${f.version}`} value={i}>{f.title} {f.version}</option>)}
          </select></label>
          {form && !fields.length && <p>This form has no field for patients.</p>}
          {fields.map((f) => <label key={f.id}><input type="checkbox" checked={picked.includes(f.id)} onChange={() => toggle(f.id)} />{f.label}</label>)}
          <label>How often <select value={plan.frequency} onChange={set('frequency')}>
            {['once', 'daily', 'weekly', 'monthly'].map((x) => <option key={x}>{x}</option>)}
          </select></label>
          <label>Start <input type="date" value={plan.start} onChange={set('start')} /></label>
          <label>End <input type="date" value={plan.end} onChange={set('end')} /></label>
          <button disabled={!picked.length}>Assign</button>
        </form>
      )}
    </section>
  );
}
