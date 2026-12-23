import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Hours from './Hours.jsx';

export default function Appointments({ patient, role, username }) {
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [day, setDay] = useState('');
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const [hoursChanged, setHoursChanged] = useState(0);

  useEffect(() => { api('/appointments/doctors').then((b) => setDoctors(b.doctors)).catch((e) => setError(e.message)); }, []);
  const load = useCallback(() => {
    if (!doctorId || !day) return setView(null);
    return api(`/appointments/doctors/${doctorId}/day/${day}`).then(setView).catch((e) => setError(e.message));
  }, [doctorId, day]);
  useEffect(() => { load(); }, [load, hoursChanged]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
    await load();
  };
  const doctor = doctors.find((d) => String(d.id) === doctorId);

  return (
    <section aria-label="Appointments">
      <h2>Appointments</h2>
      {error && <p role="alert">{error}</p>}
      <label>Doctor <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
        <option value="">choose</option>
        {doctors.map((d) => <option key={d.id} value={d.id}>{d.username}</option>)}
      </select></label>
      <label>Day <input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
      {view && (
        <>
          <p>{patient ? `Booking for ${patient.name} (${patient.mrn})` : 'Open a patient below to book a slot.'}</p>
          {!view.slots.length && <p>No hours on this day.</p>}
          <p>
            {view.slots.map((s) => (
              <button key={s.time} type="button" disabled={!s.free || !patient}
                onClick={() => run(() => api('/appointments', { patientId: patient.id, doctorId, day, time: s.time }))}>
                {s.time}{!s.free && ' booked'}
              </button>
            ))}
          </p>
          <ul>
            {view.appointments.map((a) => (
              <li key={a.id}>{a.time} {a.name} {a.mrn} <button type="button" onClick={() => run(() => api(`/appointments/${a.id}/cancel`, {}))}>Cancel</button></li>
            ))}
          </ul>
        </>
      )}
      {doctor && (role === 'admin' || (role === 'doctor' && doctor.username === username)) &&
        <Hours key={doctor.id} doctorId={doctor.id} onChange={() => setHoursChanged((n) => n + 1)} />}
    </section>
  );
}
