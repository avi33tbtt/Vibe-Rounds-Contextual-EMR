import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { summary } from './record-kinds.js';
import ConceptPicker from './ConceptPicker.jsx';
import VisitHistory from './VisitHistory.jsx';
import './visit.css';

const FIELDS = [['complaint', 'Complaint'], ['history', 'History'], ['examination', 'Examination'], ['plan', 'Plan']];
const isLive = (r) => r.resource.status !== 'entered-in-error' && r.resource.verificationStatus?.coding?.[0]?.code !== 'entered-in-error';

export default function Visit({ patientId, role, onChange }) {
  const base = `/patients/${patientId}`;
  const writes = role === 'doctor';
  const [list, setList] = useState({ visits: [], vitals: [] });
  const [records, setRecords] = useState({ diagnosis: [], medication: [], allergy: [] });
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState({});
  const [vitals, setVitals] = useState({});
  const [problem, setProblem] = useState();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [visits, ...found] = await Promise.all([
      api(`${base}/visits`), ...['diagnosis', 'medication', 'allergy'].map((k) => api(`${base}/records/${k}`))
    ]);
    setList(visits);
    const [diagnosis, medication, allergy] = found.map((f) => f.records.filter(isLive));
    setRecords({ diagnosis, medication, allergy });
  }, [base]);
  useEffect(() => { load().catch((e) => setError(e.message)); }, [load]);

  const run = async (work) => {
    setError(''); setMessage('');
    try { await work(); } catch (e) { setError(e.message); }
  };
  const show = async (id) => {
    const found = await api(`${base}/visits/${id}`);
    setOpen(found.visit);
    setNote(Object.fromEntries(FIELDS.map(([key]) => [key, found.visit[key]])));
    setVitals(Object.fromEntries(Object.entries(found.vitals).map(([key, v]) => [key, String(v.value)])));
  };
  const start = () => run(async () => {
    const { id } = await api(`${base}/visits`, {});
    await load();
    await show(id);
  });
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      await api(`${base}/visits/${open.id}/vitals`, { vitals });
      if (writes) await api(`${base}/visits/${open.id}/note`, note);
      await load();
      await show(open.id);
      onChange();
      setMessage('Saved.');
    });
  };
  const addProblem = () => run(async () => {
    await api(`${base}/records/diagnosis`, { concept: problem, encounterId: open.id });
    setProblem(undefined);
    await load();
    onChange();
  });
  // Ctrl+S saves without reaching for the mouse
  const keys = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); e.currentTarget.requestSubmit(); }
  };

  return (
    <section aria-label="Visit" className="visit">
      <h3>Visit</h3>
      {error && <p role="alert">{error}</p>}
      <p><button type="button" onClick={start}>Start a visit</button> <span role="status">{message}</span></p>
      <div className="visit-columns">
        <aside aria-label="History">
          <VisitHistory visits={list.visits} openId={open?.id} onOpen={(id) => run(() => show(id))} />
          {[['diagnosis', 'Problems'], ['medication', 'Medicines'], ['allergy', 'Allergies']].map(([kind, title]) => (
            <div key={kind}>
              <h4>{title}</h4>
              <ul>{records[kind].map((r) => <li key={r.id}>{summary(r.resource)}</li>)}</ul>
              {!records[kind].length && <p>None recorded.</p>}
            </div>
          ))}
        </aside>
        {open && (
          <div>
            <form onSubmit={save} onKeyDown={keys} aria-label="Visit note">
              <fieldset>
                <legend>Vitals</legend>
                {list.vitals.map((v) => (
                  <label key={v.key}>{v.label} ({v.unit}) <input type="number" step="any" min={v.min} max={v.max}
                    value={vitals[v.key] || ''} onChange={(e) => setVitals({ ...vitals, [v.key]: e.target.value })} /></label>
                ))}
              </fieldset>
              {FIELDS.map(([key, label]) => (
                <label key={key} className="note">{label}
                  <textarea rows={3} maxLength={5000} value={note[key] || ''} readOnly={!writes}
                    onChange={(e) => setNote({ ...note, [key]: e.target.value })} />
                </label>
              ))}
              <button>Save visit (Ctrl+S)</button>
            </form>
            {writes && (
              <div>
                <ConceptPicker label="Add a problem" value={problem} onChange={setProblem} required={false} />
                <button type="button" disabled={!problem} onClick={addProblem}>Add problem</button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
