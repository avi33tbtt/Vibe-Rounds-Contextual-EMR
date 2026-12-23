import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export default function Templates({ note, onUse }) {
  const [templates, setTemplates] = useState([]);
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => api('/visit-templates').then((b) => setTemplates(b.templates)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const keep = async () => {
    const name = window.prompt('Name for this template. Leave out anything about this patient.');
    if (!name) return;
    setError('');
    try {
      await api('/visit-templates', { ...note, name });
      await load();
    } catch (e) { setError(e.message); }
  };

  return (
    <span>
      <label>Template <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
        <option value="">choose</option>
        {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select></label>
      <button type="button" disabled={!chosen} onClick={() => onUse(templates.find((t) => String(t.id) === chosen))}>Use template</button>
      <button type="button" onClick={keep}>Save text as template</button>
      {error && <span role="alert">{error}</span>}
    </span>
  );
}
