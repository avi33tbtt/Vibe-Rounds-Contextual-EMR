import { useState } from 'react';
import { api } from './api.js';
import Records from './Records.jsx';
import Assignments from './Assignments.jsx';
import Invite from './Invite.jsx';
import Offers from './Offers.jsx';
import FormEntry from './FormEntry.jsx';
import Reported from './Reported.jsx';
import IdCard from './IdCard.jsx';
import Merge from './Merge.jsx';
import Documents from './Documents.jsx';
import Visit from './Visit.jsx';
import Queue from './Queue.jsx';
import Billing from './Billing.jsx';
import Pharmacy from './Pharmacy.jsx';
import Inpatient from './Inpatient.jsx';
import LabWorklist from './LabWorklist.jsx';
import CriticalInbox from './CriticalInbox.jsx';
import Appointments from './Appointments.jsx';

const blank = { name: '', gender: '', birthDate: '', age: '', phone: '', address: '' };

export default function Patients({ role, username, off }) {
  const on = (area) => !off.includes(area);
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [open, setOpen] = useState(null);
  const [saves, setSaves] = useState(0);
  const [changes, setChanges] = useState(0);
  const [request, setRequest] = useState(null);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');

  const run = async (work) => {
    setError('');
    try { await work(); } catch (err) { setError(err.message); }
  };
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const search = (e) => { e.preventDefault(); run(async () => setFound((await api(`/patients?q=${encodeURIComponent(q)}`)).patients)); };
  const show = (id) => run(async () => setRequest(null) || setOpen((await api(`/patients/${id}`)).patient));
  const [matches, setMatches] = useState([]);
  const register = (confirmNew) => run(async () => {
    try {
      const { patient } = await api('/patients', { ...form, confirmNew });
      setRequest(null); setMatches([]); setOpen(patient); setForm(blank);
    } catch (err) {
      setMatches(err.matches || []);
      throw err;
    }
  });
  const add = (e) => { e.preventDefault(); register(false); };

  return (
    <section className="workspace">
      {on('orders') && ['doctor', 'nurse'].includes(role) && <CriticalInbox role={role} onOpen={show} />}
      {on('appointments') && <Queue patient={open} onOpen={show} />}
      {on('orders') && ['doctor', 'nurse'].includes(role) && <LabWorklist role={role} onOpen={show} />}
      {on('inpatient') && ['admin', 'doctor', 'nurse'].includes(role) && <Inpatient role={role} patient={open} onOpen={show} />}
      {on('billing') && ['admin', 'frontdesk'].includes(role) && <Billing key={`billing|${open?.id}`} role={role} patient={open} />}
      {on('pharmacy') && ['admin', 'nurse'].includes(role) && <Pharmacy key={`rx|${open?.id}`} role={role} patient={open} />}
      {on('appointments') && <Appointments patient={open} role={role} username={username} />}
      <section aria-label="Patients">
        <h2>Patients</h2>
        {error && <p role="alert">{error}</p>}
        <form onSubmit={search}>
          <label>Find by name, MRN or phone <input type="search" value={q} onChange={(e) => setQ(e.target.value)} minLength={2} required /></label>
          <button>Find</button>
        </form>
        <ul>
          {found.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => show(p.id)} disabled={Boolean(p.mergedInto)}>{p.name}</button> {p.mrn} {p.birthDate}
              {p.mergedInto && ` (merged into ${p.mergedInto})`}
            </li>
          ))}
        </ul>
        <form onSubmit={add}>
          <label>Name <input value={form.name} onChange={set('name')} required /></label>
          <label>Gender <select value={form.gender} onChange={set('gender')} required>
            <option value="">choose</option>
            {['female', 'male', 'other', 'unknown'].map((g) => <option key={g}>{g}</option>)}
          </select></label>
          <label>Birth date <input type="date" value={form.birthDate} onChange={set('birthDate')} /></label>
          <label>or age <input type="number" min="0" max="125" value={form.age} onChange={set('age')} disabled={Boolean(form.birthDate)} required={!form.birthDate} /></label>
          <label>Phone <input value={form.phone} onChange={set('phone')} /></label>
          <label>Address <input value={form.address} onChange={set('address')} /></label>
          <button>Register patient</button>
        </form>
        {matches.length > 0 && (
          <section aria-label="Possible duplicates">
            <ul>
              {matches.map((m) => (
                <li key={m.id}>{m.name} {m.mrn} {m.gender} {m.birthDate} <button type="button" onClick={() => { setMatches([]); show(m.id); }}>Open this one</button></li>
              ))}
            </ul>
            <button type="button" onClick={() => register(true)}>Register as a new person anyway</button>
          </section>
        )}
        {on('merge') && ['admin', 'doctor'].includes(role) && <Merge />}
      </section>
      {open && <h3>{open.name} ({open.mrn}) {open.gender} {open.birthDate}{open.birthEstimated && ' (year estimated)'}</h3>}
      {open && <IdCard key={`card|${open.id}`} patientId={open.id} />}
      {on('patient-app') && open && ['doctor', 'nurse'].includes(role) && <Invite key={`invite|${open.id}`} patientId={open.id} />}
      {on('patient-app') && open && ['doctor', 'nurse'].includes(role) && <Assignments key={`assign|${open.id}`} patientId={open.id} canWrite={role === 'doctor'} />}
      {on('visits') && open && ['doctor', 'nurse'].includes(role) && <Visit off={off} key={`visit|${open.id}`} patientId={open.id} role={role} onChange={() => setChanges((n) => n + 1)} />}
      {on('documents') && open && ['doctor', 'nurse'].includes(role) && <Documents key={`docs|${open.id}`} patientId={open.id} role={role} />}
      {on('patient-app') && open && ['doctor', 'nurse'].includes(role) && <Reported key={`reported|${open.id}|${changes}`} patientId={open.id} />}
      {on('forms') && open && ['doctor', 'nurse'].includes(role) && <Offers key={`${open.id}|${changes}|${saves}`} patientId={open.id} onOpen={(o) => setRequest({ ...o })} />}
      {on('forms') && open && ['doctor', 'nurse'].includes(role) && <FormEntry key={open.id} patientId={open.id} request={request} onSaved={() => setSaves((n) => n + 1)} />}
      {on('records') && open && ['doctor', 'nurse'].includes(role) && <Records key={`${saves}|${changes}`} patientId={open.id} role={role} onChange={() => setChanges((n) => n + 1)} />}
    </section>
  );
}
