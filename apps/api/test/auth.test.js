const test = require('node:test');
const assert = require('node:assert/strict');
const { testDb, skip } = require('./test-db');
const { createApp } = require('../src/app');
const { createUser } = require('../src/auth/users');

test('wrong password and wrong role are refused; actions are logged', { skip }, async (t) => {
  const pool = await testDb(t);
  const server = createApp({ pool, env: {} }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const root = `http://127.0.0.1:${server.address().port}/api`;
  const call = (path, cookie, method = 'GET') => fetch(root + path, { method, headers: cookie ? { cookie } : {} });
  const login = (username, password) => fetch(`${root}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password })
  });

  await createUser(pool, { username: 'Nurse1', password: 'made-up-pass', role: 'nurse' });
  await assert.rejects(createUser(pool, { username: 'x2x', password: 'short', role: 'nurse' }), /10 to 200/);

  for (const path of ['/concepts?q=a', '/concepts/online?q=abc', '/terminology/sources', '/auth/me']) {
    assert.equal((await call(path)).status, 401, path);
  }
  assert.equal((await login('nurse1', 'wrong-password')).status, 401);
  assert.equal((await login('nobody', 'wrong-password')).status, 401);

  const res = await login('nurse1', 'made-up-pass');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/concepts?q=a', cookie)).status, 200);
  assert.equal((await call('/terminology/sources', cookie)).status, 403);
  assert.equal((await call('/auth/logout', cookie, 'POST')).status, 204);
  assert.equal((await call('/auth/me', cookie)).status, 401);

  // five wrong passwords lock the account, even for the right one
  for (let i = 0; i < 5; i++) await login('nurse1', 'wrong-password');
  assert.equal((await login('nurse1', 'made-up-pass')).status, 401);

  const { rows } = await pool.query('select action from audit_log order by id');
  const actions = rows.map((r) => r.action);
  for (const action of ['user.create', 'login.failed', 'login', 'access.denied', 'logout']) assert.ok(actions.includes(action), action);
  await assert.rejects(pool.query('delete from audit_log'), /cannot be changed/);
  const stored = JSON.stringify((await pool.query('select * from audit_log, app_user')).rows.map((r) => r.detail));
  assert.ok(!stored.includes('password'));
});
