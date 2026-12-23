import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const blank = { medicine: '', batchNo: '', expiry: '', quantity: '' };

export default function Pharmacy({ role, patient }) {
  const [batches, setBatches] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [form, setForm] = useState(blank);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setBatches((await api('/pharmacy/stock')).batches);
      if (patient) setPrescriptions((await api(`/pharmacy/patients/${patient.id}/prescriptions`)).prescriptions);
    } catch (e) { setError(e.message); }
  }, [patient]);
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    setError(''); setMessage('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const dispense = (id, line, again) => {
    const quantity = window.prompt('Quantity to dispense');
    const reason = quantity && again ? window.prompt('Already dispensed. Why again?') : '';
    if (!quantity || (again && !reason)) return;
    run(async () => {
      const { batches: used } = await api(`/pharmacy/prescriptions/${id}/dispense`, { line, quantity, reason });
      setMessage(`Take from: ${used.map((u) => `batch ${u.batchNo} x ${u.quantity}`).join(', ')}`);
    });
  };
  const remove = (id) => {
    const quantity = window.prompt('How many are removed?');
    const reason = quantity && window.prompt('Why?');
    if (reason) run(() => api(`/pharmacy/stock/${id}/remove`, { quantity, reason }));
  };

  return (
    <section aria-label="Pharmacy">
      <h2>Pharmacy</h2>
      {error && <p role="alert">{error}</p>}
      <p role="status">{message}</p>
      {patient && (
        <div>
          <h3>Dispense to {patient.name}</h3>
          {prescriptions.map((p) => (
            <ul key={p.id}>
              {p.items.map((item, line) => {
                const done = p.dispensed.filter((d) => d.line === line).reduce((sum, d) => sum + d.quantity, 0);
                return (
                  <li key={line}>No. {p.id}: {item.medicine}, {item.text}. Dispensed: {done}
                    <button type="button" onClick={() => dispense(p.id, line, done > 0)}>Dispense</button></li>
                );
              })}
            </ul>
          ))}
          {!prescriptions.length && <p>No prescriptions.</p>}
        </div>
      )}
      <h3>Stock</h3>
      {role === 'admin' && (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/pharmacy/stock', form); setForm(blank); }); }}>
          <label>Medicine <input value={form.medicine} maxLength={200} onChange={set('medicine')} required /></label>
          <label>Batch <input value={form.batchNo} maxLength={60} onChange={set('batchNo')} required /></label>
          <label>Expiry <input type="date" value={form.expiry} onChange={set('expiry')} required /></label>
          <label>Quantity <input type="number" min="1" value={form.quantity} onChange={set('quantity')} required /></label>
          <button>Receive stock</button>
        </form>
      )}
      <ul>
        {batches.map((b) => (
          <li key={b.id}>{b.medicine}, batch {b.batchNo}, expires {b.expiry}: {b.remaining}
            {b.expired && <strong className="flag"> Expired</strong>}
            {role === 'admin' && <button type="button" onClick={() => remove(b.id)}>Remove stock</button>}</li>
        ))}
      </ul>
      {!batches.length && <p>No stock recorded.</p>}
    </section>
  );
}
