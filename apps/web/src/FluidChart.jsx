import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export default function FluidChart({ admissionId }) {
  const path = `/inpatient/${admissionId}`;
  const [chart, setChart] = useState({ fluids: [], totals: [], observations: [], vitals: [] });
  const [vitals, setVitals] = useState({});
  const [fluid, setFluid] = useState({ direction: 'in', kind: '', ml: '' });
  const [error, setError] = useState('');
  const load = useCallback(() => api(`${path}/nursing`).then(setChart).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };
  const set = (key) => (e) => setFluid({ ...fluid, [key]: e.target.value });
  const observe = (e) => {
    e.preventDefault();
    run(async () => { await api(`${path}/observations`, { vitals }); setVitals({}); });
  };
  const add = (e) => {
    e.preventDefault();
    run(async () => { await api(`${path}/fluids`, fluid); setFluid({ ...fluid, kind: '', ml: '' }); });
  };
  const strike = (id) => {
    const reason = window.prompt('Why is this entry struck out?');
    if (reason) run(() => api(`${path}/fluids/${id}/strike`, { reason }));
  };

  return (
    <div>
      {error && <p role="alert">{error}</p>}
      <h4>Observations</h4>
      <form onSubmit={observe}>
        {chart.vitals.map((v) => (
          <label key={v.key}>{v.label} ({v.unit}) <input type="number" step="any" min={v.min} max={v.max}
            value={vitals[v.key] || ''} onChange={(e) => setVitals({ ...vitals, [v.key]: e.target.value })} /></label>
        ))}
        <button>Record observations</button>
      </form>
      <ul>{chart.observations.map((o, n) => <li key={n}>{new Date(o.at).toLocaleString()}: {o.label} {o.value} {o.unit}</li>)}</ul>
      <h4>Fluid chart</h4>
      <form onSubmit={add}>
        <label>Direction <select value={fluid.direction} onChange={set('direction')}><option value="in">In</option><option value="out">Out</option></select></label>
        <label>Fluid <input value={fluid.kind} maxLength={80} onChange={set('kind')} required /></label>
        <label>mL <input type="number" min="1" max="5000" value={fluid.ml} onChange={set('ml')} required /></label>
        <button>Add fluid</button>
      </form>
      <table>
        <thead><tr><th>Day</th><th>In (mL)</th><th>Out (mL)</th><th>Balance (mL)</th></tr></thead>
        <tbody>{chart.totals.map((t) => <tr key={t.day}><td>{t.day}</td><td>{t.in}</td><td>{t.out}</td><td>{t.balance}</td></tr>)}</tbody>
      </table>
      <ul>
        {chart.fluids.map((f) => (
          <li key={f.id}>
            {new Date(f.at).toLocaleString()}: {f.direction} {f.ml} mL {f.kind}, {f.recordedBy}
            {f.strikeReason ? <em> struck out: {f.strikeReason}</em> : <button type="button" onClick={() => strike(f.id)}>Strike out</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
