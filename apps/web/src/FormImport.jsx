import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export default function FormImport() {
  const [forms, setForms] = useState([]);
  const [checksum, setChecksum] = useState('');
  const [message, setMessage] = useState('');
  const [available, setAvailable] = useState([]);

  const refresh = useCallback(() => api('/forms').then((b) => setForms(b.forms)).catch((e) => setMessage(e.message)), []);
  useEffect(() => { refresh(); }, [refresh]);

  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setMessage('');
    try {
      const { added, form } = await api('/forms', { text: await file.text(), checksum });
      setMessage(`${form.title} ${form.version}: ${added ? 'imported' : 'already imported'}`);
      await refresh();
    } catch (err) { setMessage(err.message); }
  };

  const sync = async () => {
    setMessage('Syncing…');
    try {
      const { added, unchanged, refused } = await api('/forms/sync', {});
      setMessage([`Added ${added.length}, already here ${unchanged.length}.`, ...refused.map((r) => `Refused ${r.path}: ${r.reason}`)].join(' '));
      await refresh();
    } catch (err) { setMessage(err.message); }
  };

  const check = () => api('/forms/index', {}).then((b) => {
    setAvailable(b.available);
    setMessage([`${b.available.length} form(s) not installed.`, ...b.refused.map((r) => `Refused ${r.path}: ${r.reason}`)].join(' '));
  }, (e) => setMessage(e.message));

  const install = (f) => api('/forms/install', { formId: f.formId, version: f.version }).then(() => {
    setAvailable((list) => list.filter((x) => x.formId !== f.formId));
    return refresh();
  }).catch((e) => setMessage(e.message));

  return (
    <section>
      <h2>Forms</h2>
      <label>SHA-256 checksum (optional) <input value={checksum} onChange={(e) => setChecksum(e.target.value)} /></label>
      <label>Import a form file <input type="file" accept=".json" onChange={pick} /></label>
      <button type="button" onClick={sync}>Sync from Marketplace</button>
      <button type="button" onClick={check}>Check Marketplace</button>
      <ul>{available.map((f) => <li key={f.formId}>{f.title} {f.version} <button type="button" onClick={() => install(f)}>Install</button></li>)}</ul>
      {message && <p role="status">{message}</p>}
      <ul>{forms.map((f) => <li key={`${f.formId}|${f.version}`}>{f.title} {f.version} ({f.status})</li>)}</ul>
    </section>
  );
}
