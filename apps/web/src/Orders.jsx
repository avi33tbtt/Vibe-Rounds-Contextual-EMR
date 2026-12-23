import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import ResultLine from './ResultLine.jsx';
import ImagingReport from './ImagingReport.jsx';

export default function Orders({ patientId, visitId, canWrite }) {
  const path = `/patients/${patientId}/orders`;
  const [orders, setOrders] = useState([]);
  const [category, setCategory] = useState('lab');
  const [q, setQ] = useState('');
  const [tests, setTests] = useState([]);
  const [priority, setPriority] = useState('routine');
  const [error, setError] = useState('');

  const load = useCallback(() => api(path).then((b) => setOrders(b.orders)).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!canWrite) return undefined;
    let current = true;
    api(`${path}/catalogue?category=${category}&q=${encodeURIComponent(q.trim())}`)
      .then((b) => current && setTests(b.tests)).catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [path, category, q, canWrite]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };
  const order = (concept) => run(() => api(path, { visitId, category, priority, concept }));
  const cancel = (id) => {
    const reason = window.prompt('Why is this order cancelled?');
    if (reason) run(() => api(`${path}/${id}/cancel`, { reason }));
  };

  return (
    <section aria-label="Orders">
      <h4>Orders</h4>
      {error && <p role="alert">{error}</p>}
      {canWrite && (
        <div>
          <label>Type <select value={category} onChange={(e) => { setCategory(e.target.value); setQ(''); }}>
            <option value="lab">Lab</option><option value="imaging">Imaging</option>
          </select></label>
          <label>Priority <select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="routine">Routine</option><option value="urgent">Urgent</option>
          </select></label>
          <label>Search tests <input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <p>
            {tests.map((t) => (
              <button type="button" key={`${t.system}|${t.code}`} onClick={() => order({ system: t.system, code: t.code })}>
                {t.display}{t.sourceKind === 'demo' && ' [demo]'}
              </button>
            ))}
          </p>
        </div>
      )}
      <ul>
        {orders.map((o) => (
          <li key={o.id}>
            {o.display} ({o.priority}): <strong>{o.status}</strong> <ResultLine result={o.result} />
            {canWrite && ['ordered', 'collected', 'received'].includes(o.status)
              && <button type="button" onClick={() => cancel(o.id)}>Cancel</button>}
            {o.category === 'imaging' && o.status !== 'cancelled' && (
              <ImagingReport path={path} patientId={patientId} order={o} canWrite={canWrite} onDone={load} />
            )}
          </li>
        ))}
      </ul>
      {!orders.length && <p>No orders yet.</p>}
    </section>
  );
}
