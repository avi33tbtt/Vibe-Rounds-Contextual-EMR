// The app on a throwaway schema, with a signed-in caller per role.
const { testDb } = require('./test-db');
const { createApp } = require('../src/app');
const { createUser } = require('../src/auth/users');

async function testApp(t, env = {}) {
  const pool = await testDb(t);
  const server = createApp({ pool, env }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const root = `http://127.0.0.1:${server.address().port}/api`;
  async function signIn(role) {
    const account = { username: `test-${role}`, password: 'made-up-pass' };
    await createUser(pool, { ...account, role });
    const headers = { 'Content-Type': 'application/json' };
    const login = await fetch(`${root}/auth/login`, { method: 'POST', headers, body: JSON.stringify(account) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    return async (path, body) => {
      const res = await fetch(root + path, body === undefined
        ? { headers: { cookie } }
        : { method: 'POST', headers: { ...headers, cookie }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json().catch(() => null) };
    };
  }
  return { pool, signIn, server };
}

module.exports = { testApp };
