import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import ConceptPicker from './ConceptPicker.jsx';
import SafetyChecks from './SafetyChecks.jsx';
import PrescriptionPaper from './PrescriptionPaper.jsx';

const blank = { concept: undefined, dose: '', unit: 'tablet', route: 'oral', frequency: 'once a day', days: '', instructions: '' };

export default function Prescriptions({ patientId, visitId, canWrite, onChange }) {
  const path = `/patients/${patientId}/prescriptions`;
  const [list, setList] = useState({ prescriptions: [], choices: { units: [], routes: [], frequencies: [] } });
  const [items, setItems] = useState([]);
  const [item, setItem] = useState(blank);
  const [paper, setPaper] = useState(null);
  const [error, setError] = useState('');
  const [checks, setChecks] = useState(null);
  const [reasons, setReasons] = useState({});
  const load = useCallback(() => api(path).then(setList).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);

  // checked as the list is built, so warnings are seen before issuing
  useEffect(() => {
    let current = true;
    setChecks(null);
    if (items.length) {
      api(`${path}/check`, { items }).then((found) => current && setChecks(found)).catch((e) => current && setError(e.message));
    }
    return () => { current = false; };
  }, [items, path]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
  };
  const set = (key) => (e) => setItem({ ...item, [key]: e.target.value });
  const add = (e) => { e.preventDefault(); setItems([...items, item]); setItem(blank); };
  const issue = () => run(async () => {
    try {
      await api(path, { items, encounterId: visitId, overrides: reasons });
    } catch (e) {
      // the record may have changed since the list was built
      if (e.checks) setChecks(e.checks);
      throw e;
    }
    setItems([]);
    setReasons({});
    await load();
    onChange();
  });
  const cancel = (id) => run(async () => {
    const reason = window.prompt('Why is this prescription cancelled?');
    if (!reason) return;
    await api(`${path}/${id}/cancel`, { reason });
    setPaper(null);
    await load();
    onChange();
  });
  const select = (key, label, options) => (
    <label>{label} <select value={item[key]} onChange={set(key)}>{options.map((o) => <option key={o}>{o}</option>)}</select></label>
  );

  return (
    <section aria-label="Prescription">
      <h4>Prescription</h4>
      {error && <p role="alert">{error}</p>}
      {canWrite && (
        <>
          <form onSubmit={add} aria-label="Add a medicine">
            <ConceptPicker label="Medicine" value={item.concept} onChange={(concept) => setItem({ ...item, concept })} />
            <label>Dose <input type="number" step="any" min="0" value={item.dose} onChange={set('dose')} required /></label>
            {select('unit', 'Unit', list.choices.units)}
            {select('route', 'Route', list.choices.routes)}
            {select('frequency', 'How often', list.choices.frequencies)}
            <label>Days <input type="number" min="1" max="365" value={item.days} onChange={set('days')} required /></label>
            <label>Instructions <input value={item.instructions} maxLength={300} onChange={set('instructions')} /></label>
            <button>Add to prescription</button>
          </form>
          {items.length > 0 && (
            <>
              <ol aria-label="Not yet issued">
                {items.map((i, n) => (
                  <li key={n}>{i.concept.label || i.concept.text}: {i.dose} {i.unit}, {i.route}, {i.frequency}, {i.days} days
                    <button type="button" onClick={() => setItems(items.filter((_, x) => x !== n))}>Remove</button></li>
                ))}
              </ol>
              <SafetyChecks checks={checks} reasons={reasons} onReason={(key, value) => setReasons({ ...reasons, [key]: value })} />
              <button type="button" onClick={issue} disabled={!checks || checks.warnings.some((w) => !reasons[w.key]?.trim())}>Issue prescription</button>
            </>
          )}
        </>
      )}
      <ul aria-label="Issued">
        {list.prescriptions.map((p) => (
          <li key={p.id}>
            No. {p.id}, {new Date(p.issuedAt).toLocaleDateString('en-CA')}: {p.items.map((i) => `${i.medicine} (${i.text})`).join('; ')}
            {p.checks?.warnings.map((w) => <em key={w.key}> Overridden: {w.message} Reason: {w.reason}</em>)}
            {p.cancelledAt ? ` — cancelled: ${p.cancelReason}` : (
              <>
                <button type="button" onClick={() => run(async () => setPaper(await api(`${path}/${p.id}/print`)))}>Show to print</button>
                {canWrite && <button type="button" onClick={() => cancel(p.id)}>Cancel prescription</button>}
              </>
            )}
          </li>
        ))}
      </ul>
      {paper && <PrescriptionPaper {...paper} onClose={() => setPaper(null)} />}
    </section>
  );
}
