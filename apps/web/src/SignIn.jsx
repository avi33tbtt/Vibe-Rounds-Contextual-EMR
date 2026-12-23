import { useState } from 'react';

export default function SignIn({ onUser }) {
  const [form, setForm] = useState({ username: '', password: '', code: '' });
  const [needCode, setNeedCode] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form)
      });
      const body = await res.json();
      if (body.code) setNeedCode(true);
      if (!res.ok) return setError(body.error || 'Sign-in failed.');
      onUser(body.user);
    } catch {
      setError('API not reachable');
    }
  };

  return (
    <form onSubmit={submit}>
      <label>User name <input value={form.username} onChange={set('username')} autoComplete="username" required /></label>
      <label>Password <input type="password" value={form.password} onChange={set('password')} autoComplete="current-password" required /></label>
      {needCode && <label>Code <input value={form.code} onChange={set('code')} inputMode="numeric" autoComplete="one-time-code" required /></label>}
      <button>Sign in</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
