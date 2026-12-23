import { useState } from 'react';
import { api } from './api.js';

export default function Emergency({ denied, onChange }) {
  const [area, setArea] = useState(denied[0].area);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/emergency', { area, reason });
      setReason('');
      await onChange();
    } catch (err) { setError(err.message); }
  };

  return (
    <details>
      <summary>Emergency access</summary>
      <p>Opens a denied area for one hour. What you open is recorded and an admin reviews it.</p>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={submit}>
        <label>Area <select value={area} onChange={(e) => setArea(e.target.value)}>
          {denied.map((d) => <option key={d.area} value={d.area}>{d.area}{d.openUntil && ' (open)'}</option>)}
        </select></label>
        <label>Reason <input value={reason} minLength={10} maxLength={500} onChange={(e) => setReason(e.target.value)} required /></label>
        <button>Open</button>
      </form>
    </details>
  );
}
