import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const ASK = { collect: 'Specimen (for example blood, urine)', reject: 'Why is the specimen rejected?' };
const BUTTONS = { ordered: [['collect', 'Collect']], collected: [['receive', 'Receive'], ['reject', 'Reject']], received: [['reject', 'Reject']] };

export default function LabWorklist({ onOpen }) {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/lab/worklist').then((b) => setOrders(b.orders)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const step = async (id, name) => {
    const detail = ASK[name] ? window.prompt(ASK[name]) : '';
    if (ASK[name] && !detail) return;
    setError('');
    try { await api(`/lab/${id}/${name}`, { detail }); } catch (e) { setError(e.message); }
    await load();
  };

  return (
    <section aria-label="Lab worklist">
      <h2>Lab worklist</h2>
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={load}>Refresh</button>
      <ul>
        {orders.map((o) => (
          <li key={o.id}>
            {o.priority === 'urgent' && <strong>Urgent </strong>}
            <button type="button" onClick={() => onOpen(o.patientId)}>{o.name}</button> {o.mrn}: {o.display} ({o.status})
            {(BUTTONS[o.status] || []).map(([name, label]) => <button type="button" key={name} onClick={() => step(o.id, name)}>{label}</button>)}
          </li>
        ))}
      </ul>
      {!orders.length && <p>No open lab orders.</p>}
    </section>
  );
}
