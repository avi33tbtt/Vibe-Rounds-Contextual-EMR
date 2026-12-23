import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import LetterPaper from './LetterPaper.jsx';

export default function Letters({ patientId, canWrite }) {
  const path = `/patients/${patientId}/letters`;
  const [letters, setLetters] = useState([]);
  const [form, setForm] = useState({ kind: 'referral' });
  const [paper, setPaper] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api(path).then((b) => setLetters(b.letters)).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    setError('');
    try { await work(); } catch (e) { setError(e.message); }
  };
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const write = (e) => {
    e.preventDefault();
    run(async () => {
      await api(path, form);
      setForm({ kind: form.kind });
      await load();
    });
  };
  const cancel = (id) => run(async () => {
    const reason = window.prompt('Why is this letter cancelled?');
    if (!reason) return;
    await api(`${path}/${id}/cancel`, { reason });
    setPaper(null);
    await load();
  });

  return (
    <section aria-label="Letters">
      <h4>Referrals and certificates</h4>
      {error && <p role="alert">{error}</p>}
      {canWrite && (
        <form onSubmit={write} aria-label="Write a letter">
          <label>Kind <select value={form.kind} onChange={(e) => setForm({ kind: e.target.value })}>
            <option value="referral">referral</option>
            <option value="certificate">certificate</option>
          </select></label>
          {form.kind === 'referral' ? (
            <>
              <label>To <input value={form.to || ''} onChange={set('to')} required /></label>
              <label>Reason for referral <textarea value={form.reason || ''} onChange={set('reason')} required /></label>
              <p>Problems, medicines and allergies on record are added. Read the printed copy before handing it over.</p>
            </>
          ) : (
            <>
              <label>Statement <textarea value={form.statement || ''} onChange={set('statement')} required /></label>
              <label>From <input type="date" value={form.from || ''} onChange={set('from')} /></label>
              <label>To <input type="date" value={form.to || ''} onChange={set('to')} /></label>
            </>
          )}
          <button>Write letter</button>
        </form>
      )}
      <ul>
        {letters.map((l) => (
          <li key={l.id}>
            {l.kind} no. {l.id}, {new Date(l.writtenAt).toLocaleDateString('en-CA')}, {l.writtenBy}
            {l.cancelledAt ? ` — cancelled: ${l.cancelReason}` : (
              <>
                <button type="button" onClick={() => run(async () => setPaper(await api(`${path}/${l.id}/print`)))}>Show to print</button>
                {canWrite && <button type="button" onClick={() => cancel(l.id)}>Cancel letter</button>}
              </>
            )}
          </li>
        ))}
      </ul>
      {paper && <LetterPaper {...paper} onClose={() => setPaper(null)} />}
    </section>
  );
}
