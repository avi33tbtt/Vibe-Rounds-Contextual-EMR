import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import ResultLine from './ResultLine.jsx';
import ResultEntry from './ResultEntry.jsx';

const ASK = { 'send-back': 'Why is the result sent back?', collect: 'Specimen (for example blood, urine)', reject: 'Why is the specimen rejected?' };
const BUTTONS = { ordered: [['collect', 'Collect']], collected: [['receive', 'Receive'], ['reject', 'Reject']], received: [['reject', 'Reject']] };

export default function LabWorklist({ role, onOpen }) {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/lab/worklist').then((b) => setOrders(b.orders)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const send = async (path, body) => {
    setError('');
    try { await api(path, body); } catch (e) { setError(e.message); }
    await load();
  };
  const step = (id, name) => {
    const detail = ASK[name] ? window.prompt(ASK[name]) : '';
    if (!ASK[name] || detail) send(`/lab/${id}/${name}`, { detail });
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
            {o.status === 'received' && <ResultEntry unit={o.unit} onSave={(body) => send(`/lab/${o.id}/result`, body)} />}
            {' '}<ResultLine result={o.result} />
            {o.status === 'resulted' && role === 'doctor' && (
              <>
                <button type="button" onClick={() => step(o.id, 'verify')}>Verify</button>
                <button type="button" onClick={() => step(o.id, 'send-back')}>Send back</button>
              </>
            )}
          </li>
        ))}
      </ul>
      {!orders.length && <p>No open lab orders.</p>}
    </section>
  );
}
