import { useEffect, useState } from 'react';
import { api } from './api.js';
import Flags from './Flags.jsx';
import Trends from './Trends.jsx';
import FormFields from './FormFields.jsx';
import { shareAnswers } from '../../../packages/core/src/form-logic.mjs';

export default function FormEntry({ patientId, request, onSaved }) {
  const [forms, setForms] = useState([]);
  const [opened, setOpened] = useState([]); // [{ form, answers, units }]
  const [recent, setRecent] = useState({});
  const [error, setError] = useState('');
  const [effective, setEffective] = useState('');
  const [message, setMessage] = useState('');
  const [flags, setFlags] = useState([]);
  const [saves, setSaves] = useState(0);

  useEffect(() => {
    api('/forms').then((b) => setForms(b.forms.filter((f) => f.status !== 'retired'))).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    api(`/patients/${patientId}/recent`).then((b) => setRecent(b.recent)).catch((e) => setError(e.message));
  }, [patientId, saves]);

  const open = async (chosen) => {
    setError('');
    if (!chosen) return;
    try {
      const { form } = await api(`/forms/${encodeURIComponent(chosen.formId)}/${encodeURIComponent(chosen.version)}`);
      setOpened((list) => (list.some((o) => o.form.id === form.id) ? list : [...list, { form, answers: {}, units: {} }]));
    } catch (err) { setError(err.message); }
  };

  // an accepted offer opens its form
  useEffect(() => { if (request) open(request); }, [request]);

  const change = (index, part, id, value) =>
    setOpened((list) => list.map((o, i) => (i === index ? { ...o, [part]: { ...o[part], [id]: value } } : o)));
  const filled = shareAnswers(opened.map((o) => o.form), opened);

  const save = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setFlags([]);
    try {
      const { responses } = await api(`/patients/${patientId}/responses/together`, {
        forms: opened.map(({ form, answers, units }) => ({ formId: form.id, version: form.version, answers, units })), effective
      });
      setOpened((list) => list.map((o) => ({ ...o, answers: {}, units: {} })));
      setFlags(responses.flatMap((r) => r.flags));
      setMessage(`Saved ${new Set(responses.flatMap((r) => r.records.map((x) => x.id))).size} record(s).`);
      setSaves((n) => n + 1);
      onSaved();
    } catch (err) { setError(err.message); }
  };

  return (
    <section>
      <h4>Fill in a form</h4>
      {error && <p role="alert">{error}</p>}
      <label>Add form <select value="" onChange={(e) => open(forms[e.target.value])}>
        <option value="">choose</option>
        {forms.map((f, i) => <option key={`${f.formId}|${f.version}`} value={i}>{f.title} {f.version} ({f.status})</option>)}
      </select></label>
      {opened.length > 0 && (
        <form onSubmit={save} aria-label="Open forms" noValidate>
          <label>Date <input type="date" value={effective} onChange={(e) => setEffective(e.target.value)} /></label>
          {opened.map(({ form }, index) => (
            <section key={form.id} aria-label={form.title}>
              <h5>{form.title} <button type="button" onClick={() => setOpened((list) => list.filter((o) => o.form.id !== form.id))}>Close</button></h5>
              {filled[index].shared.size > 0 && <p><small>{filled[index].shared.size} field(s) shared with a form above are not repeated.</small></p>}
              <FormFields form={form} answers={filled[index].answers} units={filled[index].units} shared={filled[index].shared} recent={recent}
                onAnswer={(id, v) => change(index, 'answers', id, v)} onUnit={(id, v) => change(index, 'units', id, v)} />
            </section>
          ))}
          <button>Save</button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
      {message && <Flags flags={flags} />}
      {opened.map(({ form }) => <Trends key={`${form.id}|${form.version}|${saves}`} patientId={patientId} formId={form.id} version={form.version} />)}
    </section>
  );
}
