import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Letters from './Letters.jsx';

export default function Documents({ patientId, role }) {
  const path = `/patients/${patientId}/attachments`;
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const load = useCallback(() => api(path).then((b) => setFiles(b.attachments)).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);

  const upload = async (e) => {
    const input = e.target;
    const [file] = input.files;
    if (!file) return;
    setError('');
    const res = await fetch(`/api${path}?name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
    // a file over the limit is refused before it is read
    if (!res.ok) setError(res.status === 413 ? 'The file is over 5 MB.' : (await res.json().catch(() => ({}))).error || 'Upload failed.');
    input.value = '';
    await load();
  };
  const remove = async (id) => {
    const reason = window.prompt('Why is this file removed?');
    if (!reason) return;
    setError('');
    try { await api(`${path}/${id}/remove`, { reason }); } catch (e) { setError(e.message); }
    await load();
  };

  return (
    <section aria-label="Documents">
      <h3>Documents</h3>
      {error && <p role="alert">{error}</p>}
      <label>Attach a PDF or image (up to 5 MB) <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={upload} /></label>
      <ul>
        {files.map((f) => (
          <li key={f.id}>
            {f.removedAt ? <><s>{f.name}</s> removed: {f.removeReason}</> : <a href={`/api${path}/${f.id}`} download>{f.name}</a>}
            {' '}{new Date(f.uploadedAt).toLocaleDateString('en-CA')} {f.uploadedBy}
            {!f.removedAt && role === 'doctor' && <button type="button" onClick={() => remove(f.id)}>Remove</button>}
          </li>
        ))}
      </ul>
      <Letters patientId={patientId} canWrite={role === 'doctor'} />
    </section>
  );
}
