import { useState } from 'react';
import ConceptPicker from './ConceptPicker.jsx';
import { api } from './api.js';

export default function Export() {
  const [scope, setScope] = useState('all');
  const [format, setFormat] = useState('ndjson');
  const [codes, setCodes] = useState([]);
  const [typed, setTyped] = useState(undefined);
  const [patients, setPatients] = useState([]);
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [message, setMessage] = useState('');

  const search = () => api(`/patients?q=${encodeURIComponent(q)}`).then((d) => setFound(d.patients), (e) => setMessage(e.message));
  const add = (list, set, item, same) => !list.some(same) && set([...list, item]);

  async function download() {
    setMessage('');
    const res = await fetch('/api/exports', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope, format, codes, patientIds: patients.map((p) => p.id) })
    });
    if (!res.ok) return setMessage((await res.json().catch(() => ({}))).error || 'Export failed.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await res.blob());
    link.download = /filename="(.+)"/.exec(res.headers.get('content-disposition'))?.[1] || 'emr-export';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <section>
      <h2>Export for analytics</h2>
      <p>De-identified, but event dates are kept, so this is not proof of anonymity. Each export is logged.</p>
      <label>Patients <select value={scope} onChange={(e) => setScope(e.target.value)}>
        <option value="all">All</option><option value="diagnosis">With a diagnosis</option><option value="selected">Selected</option>
      </select></label>
      <label> Format <select value={format} onChange={(e) => setFormat(e.target.value)}>
        <option value="ndjson">NDJSON</option><option value="bundle">Bundle</option>
      </select></label>
      {scope === 'diagnosis' && (
        <>
          <ConceptPicker label="Diagnosis" value={typed} required={false} onChange={(c) => {
            if (!c?.code) return setTyped(c);
            add(codes, setCodes, c, (x) => x.code === c.code && x.system === c.system);
            return setTyped(undefined);
          }} />
          <ul>{codes.map((c) => <li key={`${c.system}|${c.code}`}>{c.label} ({c.code})</li>)}</ul>
        </>
      )}
      {scope === 'selected' && (
        <>
          <p><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, MRN or phone" />
            <button type="button" onClick={search}>Search</button></p>
          <ul>{found.map((p) => (
            <li key={p.id}><button type="button" onClick={() => add(patients, setPatients, p, (x) => x.id === p.id)}>Add</button> {p.name} ({p.mrn})</li>
          ))}</ul>
          <p>Chosen: {patients.map((p) => p.mrn).join(', ') || 'none'}</p>
        </>
      )}
      <p><button type="button" onClick={download}>Download</button> {message}</p>
    </section>
  );
}
