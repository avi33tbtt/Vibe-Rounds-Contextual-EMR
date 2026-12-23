import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import BedSetup from './BedSetup.jsx';
import Stay from './Stay.jsx';
import Summaries from './Summaries.jsx';

export default function Inpatient({ role, patient, onOpen }) {
  const clinical = role !== 'admin';
  const [wards, setWards] = useState([]);
  const [admissions, setAdmissions] = useState([]);
  const [bedId, setBedId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [stay, setStay] = useState(null);

  const load = useCallback(async () => {
    try {
      setWards((await api('/wards')).wards);
      if (clinical) setAdmissions((await api('/inpatient')).admissions);
    } catch (e) { setError(e.message); }
  }, [clinical]);
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };
  const free = wards.flatMap((w) => w.beds.filter((b) => !b.occupied).map((b) => ({ id: b.id, name: `${w.name} ${b.label}` })));
  const admit = (e) => {
    e.preventDefault();
    run(async () => { await api('/inpatient', { patientId: patient.id, bedId, reason }); setReason(''); setBedId(''); });
  };
  const transfer = (id) => (e) => {
    const to = e.target.value;
    const why = to && window.prompt('Why is the patient moved?');
    if (why) run(() => api(`/inpatient/${id}/transfer`, { bedId: to, reason: why }));
  };
  const bedOptions = free.map((b) => <option key={b.id} value={b.id}>{b.name}</option>);

  return (
    <section aria-label="Inpatients">
      <h2>Inpatients</h2>
      {error && <p role="alert">{error}</p>}
      {role === 'admin' && <BedSetup wards={wards} onChange={load} />}
      {clinical && <button type="button" onClick={load}>Refresh beds</button>}
      {role === 'doctor' && patient && !admissions.some((a) => a.patientId === patient.id) && (
        <form onSubmit={admit}>
          <label>Bed for {patient.name} <select value={bedId} onChange={(e) => setBedId(e.target.value)} required>
            <option value="">choose</option>{bedOptions}
          </select></label>
          <label>Reason for admission <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} required /></label>
          <button>Admit</button>
        </form>
      )}
      <ul>
        {admissions.map((a) => (
          <li key={a.id}>
            {a.ward} {a.bed}: <button type="button" onClick={() => onOpen(a.patientId)}>{a.name}</button> {a.mrn}, {a.reason}{' '}
            <button type="button" onClick={() => setStay(stay === a.id ? null : a.id)}>Chart</button>
            <label>Move to <select value="" onChange={transfer(a.id)}><option value="">choose</option>{bedOptions}</select></label>
            {stay === a.id && <Stay admission={a} role={role} onDischarged={() => { setStay(null); load(); }} />}
          </li>
        ))}
      </ul>
      {clinical && patient && <Summaries key={`${patient.id}|${admissions.length}`} patient={patient} />}
      {clinical && !admissions.length && <p>No one is admitted.</p>}
    </section>
  );
}
