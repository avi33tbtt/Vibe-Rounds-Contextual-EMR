import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const COLUMNS = [['waiting', 'Waiting'], ['with_doctor', 'With doctor'], ['done', 'Done'], ['left', 'Left']];
const ACTIONS = { waiting: [['with_doctor', 'Call'], ['left', 'Left']], with_doctor: [['done', 'Done'], ['waiting', 'Back to waiting']] };

export default function Queue({ patient, onOpen }) {
  const [tokens, setTokens] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => api('/queue').then((b) => setTokens(b.tokens)).catch((e) => setError(e.message)), []);
  useEffect(() => { api('/appointments/doctors').then((b) => setDoctors(b.doctors)).catch((e) => setError(e.message)); }, []);
  // other desks change the queue too
  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };

  return (
    <section aria-label="Queue">
      <h2>Today&apos;s queue</h2>
      {error && <p role="alert">{error}</p>}
      <label>Doctor <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
        <option value="">any</option>
        {doctors.map((d) => <option key={d.id} value={d.id}>{d.username}</option>)}
      </select></label>
      <button type="button" disabled={!patient} onClick={() => run(() => api('/queue', { patientId: patient.id, doctorId }))}>
        {patient ? `Give ${patient.name} a token` : 'Open a patient to give a token'}
      </button>
      <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
        {COLUMNS.map(([status, title]) => (
          <section key={status} aria-label={title}>
            <h3>{title}</h3>
            <ul>
              {tokens.filter((t) => t.status === status).map((t) => (
                <li key={t.id}>
                  <strong>{t.number}</strong> <button type="button" onClick={() => onOpen(t.patientId)}>{t.name}</button> {t.mrn} {t.doctor}
                  {(ACTIONS[status] || []).map(([next, label]) => (
                    <button key={next} type="button" onClick={() => run(() => api(`/queue/${t.id}/status`, { status: next }))}>{label}</button>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}
