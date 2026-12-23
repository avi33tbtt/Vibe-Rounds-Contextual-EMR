import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const blank = { username: '', password: '', role: 'doctor' };
const ROLES = ['admin', 'doctor', 'nurse', 'frontdesk'];

export default function AccessAdmin() {
  const [data, setData] = useState(null);
  const [user, setUser] = useState(blank);
  const [notes, setNotes] = useState({});
  const [error, setError] = useState('');
  const load = useCallback(() => api('/access').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const send = async (path, body) => {
    setError('');
    try { await api(path, body); await load(); return true; } catch (err) { setError(err.message); return false; }
  };
  const set = (key) => (e) => setUser({ ...user, [key]: e.target.value });
  if (!data) return error ? <p role="alert">{error}</p> : null;
  const allowed = (role, area) => !data.denied.some((d) => d.role === role && d.area === area);

  return (
    <section>
      <h2>Users and permissions</h2>
      {error && <p role="alert">{error}</p>}
      <table>
        <thead><tr><th>Area</th>{data.roles.map((r) => <th key={r}>{r}</th>)}</tr></thead>
        <tbody>
          {data.areas.map((area) => (
            <tr key={area}><td>{area}</td>{data.roles.map((role) => (
              <td key={role}><input type="checkbox" aria-label={`${role} ${area}`} checked={allowed(role, area)}
                onChange={() => send('/access/roles', { role, area, allowed: !allowed(role, area) })} /></td>
            ))}</tr>
          ))}
        </tbody>
      </table>
      <p>Unticking takes access away. A tick never gives a role more than it has by design.</p>
      <ul>
        {data.users.map((u) => (
          <li key={u.id}>{u.username}{!u.active && ' (disabled)'}{' '}
            <select aria-label={`Role of ${u.username}`} value={u.role} onChange={(e) => send(`/access/users/${u.id}`, { role: e.target.value })}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>{' '}
            <button type="button" onClick={() => send(`/access/users/${u.id}`, { active: !u.active })}>{u.active ? 'Disable' : 'Enable'}</button>
            {u.mfaOn && <button type="button" onClick={() => send(`/access/users/${u.id}`, { resetMfa: true })}>Reset two-step</button>}
          </li>
        ))}
      </ul>
      <form onSubmit={async (e) => { e.preventDefault(); if (await send('/access/users', user)) setUser(blank); }}>
        <label>User name <input value={user.username} onChange={set('username')} required /></label>
        <label>Password <input type="password" value={user.password} minLength={10} onChange={set('password')} autoComplete="new-password" required /></label>
        <label>Role <select value={user.role} onChange={set('role')}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
        <button>Add user</button>
      </form>
      <h3>Emergency access to review</h3>
      <ul>
        {data.emergencies.map((e) => (
          <li key={e.id}>{e.username} opened {e.area} on {new Date(e.at).toLocaleString()}: {e.reason}
            {e.reviewedBy ? <> — reviewed by {e.reviewedBy}: {e.note}</> : (
              <form onSubmit={(ev) => { ev.preventDefault(); send(`/access/emergencies/${e.id}`, { note: notes[e.id] }); }}>
                <label>Review note <input value={notes[e.id] || ''} maxLength={500} onChange={(ev) => setNotes({ ...notes, [e.id]: ev.target.value })} required /></label>
                <button>Mark reviewed</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
