import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export default function FormImport() {
  const [forms, setForms] = useState([]);
  const [checksum, setChecksum] = useState('');
  const [message, setMessage] = useState('');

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

  return (
    <section>
      <h2>Forms</h2>
      <label>SHA-256 checksum (optional) <input value={checksum} onChange={(e) => setChecksum(e.target.value)} /></label>
      <label>Import a form file <input type="file" accept=".json" onChange={pick} /></label>
      <button type="button" onClick={sync}>Sync from Marketplace</button>
      {message && <p role="status">{message}</p>}
      <ul>{forms.map((f) => <li key={`${f.formId}|${f.version}`}>{f.title} {f.version} ({f.status})</li>)}</ul>
    </section>
  );
}
