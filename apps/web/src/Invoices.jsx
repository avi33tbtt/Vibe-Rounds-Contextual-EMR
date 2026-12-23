import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export default function Invoices({ patientId, role, version }) {
  const path = `/billing/patients/${patientId}/invoices`;
  const [invoices, setInvoices] = useState([]);
  const [method, setMethod] = useState('cash');
  const [error, setError] = useState('');
  const load = useCallback(() => api(path).then((b) => setInvoices(b.invoices)).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load, version]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };
  const money = (id, kind, suggested) => {
    const amount = window.prompt(`Amount of the ${kind} (${method})`, suggested);
    if (!amount) return;
    const reason = kind === 'refund' ? window.prompt('Why is it refunded?') : '';
    if (kind === 'payment' || reason) run(() => api(`/billing/invoices/${id}/${kind}s`, { amount, method, reason }));
  };
  const cancel = (id) => {
    const reason = window.prompt('Why is this invoice cancelled?');
    if (reason) run(() => api(`/billing/invoices/${id}/cancel`, { reason }));
  };

  return (
    <div>
      <h3>Invoices</h3>
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={() => run(() => api(path, {}))}>Make invoice from new charges</button>
      <label>Method <select value={method} onChange={(e) => setMethod(e.target.value)}>
        {['cash', 'card', 'transfer', 'insurance'].map((m) => <option key={m}>{m}</option>)}
      </select></label>
      <ul>
        {invoices.map((i) => (
          <li key={i.id}>
            No. {i.id}: {i.lines.map((l) => `${l.description} ${l.amount}`).join('; ')}. Total {i.total}, paid {i.paid}, due {i.due}
            {i.cancelledAt ? <em> cancelled: {i.cancelReason}</em> : (
              <>
                {Number(i.due) > 0 && <button type="button" onClick={() => money(i.id, 'payment', i.due)}>Take payment</button>}
                {role === 'admin' && Number(i.paid) > 0 && <button type="button" onClick={() => money(i.id, 'refund', i.paid)}>Refund</button>}
                {role === 'admin' && Number(i.paid) === 0 && <button type="button" onClick={() => cancel(i.id)}>Cancel invoice</button>}
              </>
            )}
            <ul>{i.payments.map((p, n) => <li key={n}>{p.kind} {p.amount} {p.method}{p.reason && `, ${p.reason}`}</li>)}</ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
