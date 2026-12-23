import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Invoices from './Invoices.jsx';
import Insurance from './Insurance.jsx';
import DayClose from './DayClose.jsx';

const blank = { name: '', price: '', system: '', code: '' };

export default function Billing({ role, patient }) {
  const [prices, setPrices] = useState([]);
  const [account, setAccount] = useState(null);
  const [form, setForm] = useState(blank);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setPrices((await api('/billing/prices')).prices);
      if (patient) setAccount(await api(`/billing/patients/${patient.id}`));
    } catch (e) { setError(e.message); }
  }, [patient]);
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    setError(''); setMessage('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const add = (e) => { e.preventDefault(); run(async () => { await api('/billing/prices', form); setForm(blank); }); };
  const charge = () => run(async () => {
    const { added } = await api(`/billing/patients/${patient.id}/charges`, {});
    setMessage(`${added} new charge${added === 1 ? '' : 's'}.`);
  });

  return (
    <section aria-label="Billing">
      <h2>Billing</h2>
      {error && <p role="alert">{error}</p>}
      {patient && account && (
        <div>
          <h3>Charges for {patient.name}</h3>
          <button type="button" onClick={charge}>Add charges from orders</button> <span role="status">{message}</span>
          <ul>
            {account.charges.map((c) => <li key={c.id}>{c.description}: {c.voidedAt ? <><s>{c.amount}</s> void, {c.voidReason}</> : c.amount}</li>)}
          </ul>
          <p>Total: <strong>{account.total}</strong></p>
          {account.unpriced.length > 0 && <p role="alert">No price for: {account.unpriced.map((o) => o.display).join('; ')}</p>}
        </div>
      )}
      {patient && <Invoices patientId={patient.id} role={role} onChange={load} version={account} />}
      {patient && <Insurance patientId={patient.id} role={role} />}
      <DayClose />
      <h3>Price list</h3>
      {role === 'admin' && (
        <form onSubmit={add}>
          <label>Name <input value={form.name} maxLength={200} onChange={set('name')} required /></label>
          <label>Price <input type="number" min="0" step="0.01" value={form.price} onChange={set('price')} required /></label>
          <label>Code system (optional) <input value={form.system} onChange={set('system')} /></label>
          <label>Code (optional) <input value={form.code} onChange={set('code')} /></label>
          <button>Add price</button>
        </form>
      )}
      <ul>
        {prices.map((p) => (
          <li key={p.id}>{p.name}: {p.price}
            {role === 'admin' && <button type="button" onClick={() => run(() => api(`/billing/prices/${p.id}/retire`, {}))}>Retire</button>}</li>
        ))}
      </ul>
      {!prices.length && <p>No prices yet.</p>}
    </section>
  );
}
