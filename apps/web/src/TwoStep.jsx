import { useState } from 'react';
import { api } from './api.js';

export default function TwoStep({ onDone }) {
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const run = async (work) => {
    setError('');
    try { await work(); } catch (err) { setError(err.message); }
  };

  return (
    <details>
      <summary>Turn on two-step sign-in</summary>
      {error && <p role="alert">{error}</p>}
      {secret ? (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/auth/mfa/enable', { code }); await onDone(); }); }}>
          <p>Add this key to an authenticator app: <code>{secret}</code></p>
          <label>Code <input value={code} inputMode="numeric" maxLength={6} onChange={(e) => setCode(e.target.value)} required /></label>
          <button>Turn on</button>
        </form>
      ) : <button type="button" onClick={() => run(async () => setSecret((await api('/auth/mfa/setup', {})).secret))}>Show the key</button>}
    </details>
  );
}
