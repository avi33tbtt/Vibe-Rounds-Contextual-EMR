import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const blank = { insurerId: '', memberNumber: '', validFrom: '', validTo: '' };

export default function Insurance({ patientId, role }) {
  const base = `/billing/patients/${patientId}`;
  const [insurers, setInsurers] = useState([]);
  const [data, setData] = useState({ policies: [], claims: [] });
  const [form, setForm] = useState(blank);
  const [claim, setClaim] = useState({ invoiceId: '', policyId: '' });
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setInsurers((await api('/billing/insurers')).insurers);
      setData(await api(`${base}/insurance`));
    } catch (e) { setError(e.message); }
  }, [base]);
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const addInsurer = () => {
    const name = window.prompt('Insurer name');
    if (name) run(() => api('/billing/insurers', { name }));
  };

  return (
    <div>
      <h3>Insurance</h3>
      {error && <p role="alert">{error}</p>}
      {role === 'admin' && <button type="button" onClick={addInsurer}>Add insurer</button>}
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api(`${base}/policies`, form); setForm(blank); }); }}>
        <label>Insurer <select value={form.insurerId} onChange={set('insurerId')} required>
          <option value="">choose</option>{insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select></label>
        <label>Member number <input value={form.memberNumber} maxLength={60} onChange={set('memberNumber')} required /></label>
        <label>Valid from <input type="date" value={form.validFrom} onChange={set('validFrom')} required /></label>
        <label>Valid to <input type="date" value={form.validTo} onChange={set('validTo')} required /></label>
        <button>Add policy</button>
      </form>
      <ul>{data.policies.map((p) => <li key={p.id}>{p.insurer} {p.memberNumber}, {p.validFrom} to {p.validTo}</li>)}</ul>
      {data.policies.length > 0 && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => api(`/billing/invoices/${claim.invoiceId}/claims`, { policyId: claim.policyId })); }}>
          <label>Invoice number <input type="number" min="1" value={claim.invoiceId} onChange={(e) => setClaim({ ...claim, invoiceId: e.target.value })} required /></label>
          <label>Policy <select value={claim.policyId} onChange={(e) => setClaim({ ...claim, policyId: e.target.value })} required>
            <option value="">choose</option>{data.policies.map((p) => <option key={p.id} value={p.id}>{p.insurer} {p.memberNumber}</option>)}
          </select></label>
          <button>Make claim</button>
        </form>
      )}
      <ul>
        {data.claims.map((c) => (
          <li key={c.id}>Claim {c.id} for invoice {c.invoiceId}
            {c.cancelledAt ? <em> cancelled</em> : (
              <>
                {' '}<a href={`/api/billing/claims/${c.id}/export`} download>Download</a>
                <button type="button" onClick={() => run(() => api(`/billing/claims/${c.id}/cancel`, {}))}>Cancel claim</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
