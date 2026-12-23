import { useState } from 'react';
import { api } from './api.js';
import Records from './Records.jsx';
import Assignments from './Assignments.jsx';
import Invite from './Invite.jsx';
import Offers from './Offers.jsx';
import FormEntry from './FormEntry.jsx';
import Reported from './Reported.jsx';

const blank = { name: '', gender: 'unknown', birthDate: '', phone: '' };

export default function Patients({ role }) {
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
  const add = (e) => {
    e.preventDefault();
    run(async () => { setRequest(null); setOpen((await api('/patients', form)).patient); setForm(blank); });
  };

  return (
    <section>
      <h2>Patients</h2>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={search}>
        <label>Find by name, MRN or phone <input type="search" value={q} onChange={(e) => setQ(e.target.value)} minLength={2} required /></label>
        <button>Find</button>
      </form>
      <ul>
        {found.map((p) => (
          <li key={p.id}><button type="button" onClick={() => show(p.id)}>{p.name}</button> {p.mrn} {p.birthDate}</li>
        ))}
      </ul>
      <form onSubmit={add}>
        <label>Name <input value={form.name} onChange={set('name')} required /></label>
        <label>Gender <select value={form.gender} onChange={set('gender')}>
          {['unknown', 'female', 'male', 'other'].map((g) => <option key={g}>{g}</option>)}
        </select></label>
        <label>Birth date <input type="date" value={form.birthDate} onChange={set('birthDate')} /></label>
        <label>Phone <input value={form.phone} onChange={set('phone')} /></label>
        <button>Add patient</button>
      </form>
      {open && <h3>{open.name} ({open.mrn}) {open.gender} {open.birthDate}</h3>}
      {open && ['doctor', 'nurse'].includes(role) && <Invite key={`invite|${open.id}`} patientId={open.id} />}
      {open && ['doctor', 'nurse'].includes(role) && <Assignments key={`assign|${open.id}`} patientId={open.id} canWrite={role === 'doctor'} />}
      {open && ['doctor', 'nurse'].includes(role) && <Reported key={`reported|${open.id}|${changes}`} patientId={open.id} />}
      {open && ['doctor', 'nurse'].includes(role) && <Offers key={`${open.id}|${changes}|${saves}`} patientId={open.id} onOpen={(o) => setRequest({ ...o })} />}
      {open && ['doctor', 'nurse'].includes(role) && <FormEntry key={open.id} patientId={open.id} request={request} onSaved={() => setSaves((n) => n + 1)} />}
      {open && ['doctor', 'nurse'].includes(role) && <Records key={saves} patientId={open.id} role={role} onChange={() => setChanges((n) => n + 1)} />}
    </section>
  );
}
