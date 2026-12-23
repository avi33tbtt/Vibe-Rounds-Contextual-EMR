import { useEffect, useState } from 'react';
import { api } from './api.js';
import FormFields from './FormFields.jsx';

export default function FormEntry() {
  const [forms, setForms] = useState([]);
  const [form, setForm] = useState(null);
  const [answers, setAnswers] = useState({});
  const [units, setUnits] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    api('/forms').then((b) => setForms(b.forms.filter((f) => f.status !== 'retired'))).catch((e) => setError(e.message));
  }, []);

  const open = async (e) => {
    const chosen = forms[e.target.value];
    setForm(null);
    setAnswers({});
    setUnits({});
    setError('');
    if (!chosen) return;
    try {
      setForm((await api(`/forms/${encodeURIComponent(chosen.formId)}/${encodeURIComponent(chosen.version)}`)).form);
    } catch (err) { setError(err.message); }
  };

  return (
    <section>
      <h4>Fill in a form</h4>
      {error && <p role="alert">{error}</p>}
      <label>Form <select onChange={open} defaultValue="">
        <option value="">choose</option>
        {forms.map((f, i) => <option key={`${f.formId}|${f.version}`} value={i}>{f.title} {f.version} ({f.status})</option>)}
      </select></label>
      {form && (
        <FormFields form={form} answers={answers} units={units}
          onAnswer={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))} onUnit={(id, v) => setUnits((u) => ({ ...u, [id]: v }))} />
      )}
    </section>
  );
}
