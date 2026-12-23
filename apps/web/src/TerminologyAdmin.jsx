import { useCallback, useEffect, useState } from 'react';

async function call(url, options) {
  const res = await fetch(url, options);
  const body = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

const api = '/api/terminology';
const empty = { file: '', type: '', system: '', release: '', licence: '', replace: false };

export default function TerminologyAdmin() {
  const [data, setData] = useState({ files: [], types: [], sources: [], job: null });
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const [files, sources, job] = await Promise.all([call(`${api}/files`), call(`${api}/sources`), call(`${api}/job`)]);
    setData({ ...files, ...sources, ...job });
  }, []);
  const run = async (work) => {
    setError('');
    try { await work(); await refresh(); } catch (err) { setError(err.message); }
  };

  useEffect(() => { refresh().catch((err) => setError(err.message)); }, [refresh]);
  const running = data.job?.status === 'running';
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => refresh().catch((err) => setError(err.message)), 1000);
    return () => clearInterval(timer);
  }, [running, refresh]);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const pick = (e) => setForm({ ...form, file: e.target.value, type: data.files.find((f) => f.name === e.target.value)?.type || '' });
  const upload = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) {
      run(() => call(`${api}/files?name=${encodeURIComponent(file.name)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file
      }));
    }
  };
  const load = (e) => {
    e.preventDefault();
    run(() => call(`${api}/load`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }));
  };
  const remove = (s) => {
    if (window.confirm(`Remove ${s.name}? Saved records keep their codes.`)) run(() => call(`${api}/sources/${s.id}`, { method: 'DELETE' }));
  };
  const needsSystem = data.types.find((t) => t.id === form.type)?.needsSystem;

  return (
    <section>
      <h2>Terminology</h2>
      {error && <p role="alert">{error}</p>}
      <label>Add a file <input type="file" accept=".txt,.csv,.rrf,.json,.gz" onChange={upload} /></label>
      <form onSubmit={load}>
        <label>File <select value={form.file} onChange={pick} required>
          <option value="">choose</option>
          {data.files.map((f) => <option key={f.name}>{f.name}</option>)}
        </select></label>
        <label>Type <select value={form.type} onChange={set('type')} required>
          <option value="">choose</option>
          {data.types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select></label>
        {needsSystem && <label>Code system URI <input value={form.system} onChange={set('system')} required /></label>}
        <label>Release <input value={form.release} onChange={set('release')} /></label>
        <label>Licence note <input value={form.licence} onChange={set('licence')} /></label>
        <label><input type="checkbox" checked={form.replace} onChange={set('replace')} /> Replace if already loaded</label>
        <button disabled={running}>Load</button>
      </form>
      {data.job && (
        <p role="status">
          {data.job.file}: {data.job.status}
          {data.job.error && ` - ${data.job.error}`}
          {data.job.result && ` - ${data.job.result.concepts} concepts, ${data.job.result.links} links`}
        </p>
      )}
      <table>
        <thead><tr><th>Loaded</th><th>Release</th><th>Concepts</th><th>Links</th><th>When</th><th /></tr></thead>
        <tbody>
          {data.sources.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td><td>{s.kind === 'demo' ? 'demo' : s.release}</td><td>{s.concepts}</td><td>{s.links}</td>
              <td>{new Date(s.loadedAt).toLocaleString()}</td>
              <td><button type="button" onClick={() => remove(s)} disabled={running}>Remove</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
