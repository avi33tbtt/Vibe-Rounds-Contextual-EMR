import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import ConceptPicker from './ConceptPicker.jsx';
import SafetyChecks from './SafetyChecks.jsx';

const blank = { concept: undefined, dose: '', unit: 'tablet', route: 'oral', frequency: 'once a day', days: '', instructions: '' };

export default function MedicineChart({ admissionId, canOrder }) {
  const path = `/inpatient/${admissionId}/medicines`;
  const [list, setList] = useState({ orders: [], choices: { units: [], routes: [], frequencies: [] } });
  const [item, setItem] = useState(blank);
  const [checks, setChecks] = useState(null);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState('');
  const load = useCallback(() => api(path).then(setList).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) {
      if (e.checks) setChecks(e.checks);
      setError(e.message);
    }
    await load();
  };
  const change = (next) => { setItem(next); setChecks(null); setReasons({}); };
  const set = (key) => (e) => change({ ...item, [key]: e.target.value });
  const order = (e) => {
    e.preventDefault();
    run(async () => { await api(path, { item, overrides: reasons }); change(blank); });
  };
  const dose = (id, outcome) => {
    const reason = outcome === 'given' ? '' : window.prompt(`Why was the dose ${outcome}?`);
    if (outcome === 'given' || reason) run(() => api(`${path}/${id}/doses`, { outcome, reason }));
  };
  const stop = (id) => {
    const reason = window.prompt('Why is this medicine stopped?');
    if (reason) run(() => api(`${path}/${id}/stop`, { reason }));
  };
  const select = (key, label, options) => (
    <label>{label} <select value={item[key]} onChange={set(key)}>{options.map((o) => <option key={o}>{o}</option>)}</select></label>
  );

  return (
    <div>
      <h4>Medicines in hospital</h4>
      {error && <p role="alert">{error}</p>}
      {canOrder && (
        <form onSubmit={order}>
          <ConceptPicker label="Medicine" value={item.concept} onChange={(concept) => change({ ...item, concept })} />
          <label>Dose <input type="number" step="any" min="0" value={item.dose} onChange={set('dose')} required /></label>
          {select('unit', 'Unit', list.choices.units)}
          {select('route', 'Route', list.choices.routes)}
          {select('frequency', 'How often', list.choices.frequencies)}
          <label>Days <input type="number" min="1" max="365" value={item.days} onChange={set('days')} required /></label>
          <label>Instructions <input value={item.instructions} maxLength={300} onChange={set('instructions')} /></label>
          {checks && <SafetyChecks checks={checks} reasons={reasons} onReason={(key, value) => setReasons({ ...reasons, [key]: value })} />}
          <button>Order medicine</button>
        </form>
      )}
      <ul>
        {list.orders.map((o) => (
          <li key={o.id}>
            <strong>{o.item.medicine}</strong>: {o.item.text}
            {o.checks.warnings.map((w) => <em key={w.key}> Overridden: {w.message} Reason: {w.reason}</em>)}
            {o.stoppedAt ? <em> Stopped: {o.stopReason}</em> : (
              <>
                {['given', 'held', 'missed'].map((outcome) => <button type="button" key={outcome} onClick={() => dose(o.id, outcome)}>{outcome}</button>)}
                {canOrder && <button type="button" onClick={() => stop(o.id)}>Stop</button>}
              </>
            )}
            <ul>{o.doses.map((d, n) => <li key={n}>{new Date(d.at).toLocaleString()}: {d.outcome} by {d.by}{d.reason && `, ${d.reason}`}</li>)}</ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
