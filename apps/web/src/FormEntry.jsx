import { useEffect, useState } from 'react';
import { api } from './api.js';
import Flags from './Flags.jsx';
import Trends from './Trends.jsx';
import FormFields from './FormFields.jsx';

export default function FormEntry({ patientId, request, onSaved }) {
  const [forms, setForms] = useState([]);
  const [form, setForm] = useState(null);
  const [answers, setAnswers] = useState({});
  const [units, setUnits] = useState({});
  const [error, setError] = useState('');
  const [effective, setEffective] = useState('');
  const [message, setMessage] = useState('');
  const [flags, setFlags] = useState([]);
  const [saves, setSaves] = useState(0);

  useEffect(() => {
    api('/forms').then((b) => setForms(b.forms.filter((f) => f.status !== 'retired'))).catch((e) => setError(e.message));
  }, []);

  const open = async (chosen) => {
    setForm(null);
    setAnswers({});
    setUnits({});
    setError('');
    setMessage('');
    setFlags([]);
    if (!chosen) return;
    try {
      setForm((await api(`/forms/${encodeURIComponent(chosen.formId)}/${encodeURIComponent(chosen.version)}`)).form);
    } catch (err) { setError(err.message); }
  };

  // an accepted offer opens its form
  useEffect(() => { if (request) open(request); }, [request]);

  const save = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setFlags([]);
    try {
      const { response } = await api(`/patients/${patientId}/responses`, { formId: form.id, version: form.version, answers, units, effective });
      setAnswers({});
      setUnits({});
      setFlags(response.flags);
      setMessage(`Saved ${response.records.length} record(s).`);
      setSaves((n) => n + 1);
      onSaved();
    } catch (err) { setError(err.message); }
  };

  return (
    <section>
      <h4>Fill in a form</h4>
      {error && <p role="alert">{error}</p>}
      <label>Form <select onChange={(e) => open(forms[e.target.value])} defaultValue="">
        <option value="">choose</option>
        {forms.map((f, i) => <option key={`${f.formId}|${f.version}`} value={i}>{f.title} {f.version} ({f.status})</option>)}
      </select></label>
      {form && (
        <form onSubmit={save} aria-label={form.title} noValidate>
          <label>Date <input type="date" value={effective} onChange={(e) => setEffective(e.target.value)} /></label>
          <FormFields form={form} answers={answers} units={units}
            onAnswer={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))} onUnit={(id, v) => setUnits((u) => ({ ...u, [id]: v }))} />
          <button>Save form</button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
      {message && <Flags flags={flags} />}
      {form && <Trends key={`${form.id}|${form.version}|${saves}`} patientId={patientId} formId={form.id} version={form.version} />}
    </section>
  );
}
