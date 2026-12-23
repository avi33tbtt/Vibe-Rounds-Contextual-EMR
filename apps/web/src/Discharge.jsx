import { useState } from 'react';
import { api } from './api.js';

export default function Discharge({ admissionId, onDone }) {
  const path = `/inpatient/${admissionId}/discharge`;
  const [data, setData] = useState(null);
  const [summary, setSummary] = useState({});
  const [checklist, setChecklist] = useState({});
  const [error, setError] = useState('');
  const open = async () => {
    setError('');
    try { setData(await api(path)); } catch (e) { setError(e.message); }
  };
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(path, { summary, checklist, seenOrders: data.open.orders.map((o) => o.id), seenCriticals: data.open.criticals.map((c) => c.id) });
      onDone();
    } catch (err) {
      setError(err.message);
      // show what changed; the typed summary is kept
      api(path).then(setData).catch(() => {});
    }
  };

  return (
    <div>
      <h4>Discharge</h4>
      {error && <p role="alert">{error}</p>}
      {!data && <button type="button" onClick={open}>Start discharge</button>}
      {data && (
        <form onSubmit={submit}>
          <p><strong>Still open:</strong></p>
          <ul>
            {data.open.orders.map((o) => <li key={`o${o.id}`}>{o.display} ({o.status})</li>)}
            {data.open.criticals.map((c) => <li key={`c${c.id}`} className="flag">Critical result not acknowledged: {c.display}</li>)}
          </ul>
          {!data.open.orders.length && !data.open.criticals.length && <p>No open orders or results.</p>}
          {data.parts.map(([key, label, required]) => (
            <label key={key} className="note">{label}
              <textarea rows={2} maxLength={5000} required={required} value={summary[key] || ''}
                onChange={(e) => setSummary({ ...summary, [key]: e.target.value })} />
            </label>
          ))}
          {Object.entries(data.checklist).map(([key, label]) => (
            <label key={key}><input type="checkbox" required checked={Boolean(checklist[key])}
              onChange={(e) => setChecklist({ ...checklist, [key]: e.target.checked })} /> {label}</label>
          ))}
          <p>Running medicine orders are stopped at discharge.</p>
          <button>Discharge patient</button>
        </form>
      )}
    </div>
  );
}
