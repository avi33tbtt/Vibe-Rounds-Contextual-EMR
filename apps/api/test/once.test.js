const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('the same save sent again, or twice at once, is stored once', { skip }, async (t) => {
  const { signIn, pool, server } = await testApp(t);
  await signIn('doctor');
  const root = `http://127.0.0.1:${server.address().port}/api`;
  const login = await fetch(`${root}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'test-doctor', password: 'made-up-pass' })
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const save = async (key, name) => {
    const res = await fetch(`${root}/patients`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie, 'Idempotency-Key': key },
      body: JSON.stringify({ name, gender: 'female', age: 33, confirmNew: true })
    });
    return { status: res.status, body: await res.json() };
  };
  const count = async () => Number((await pool.query('select count(*) from patient_identity')).rows[0].count);
  const first = await save('a', 'Synthetic Once');
  assert.deepEqual(await save('a', 'Synthetic Once'), first);
  const both = await Promise.all([save('b', 'Synthetic Twice'), save('b', 'Synthetic Twice')]);
  assert.ok(both.some((r) => r.status === 201));
  assert.equal(await count(), 2);
  assert.equal((await save('c', '')).status, 400);
  assert.equal((await save('c', 'Synthetic Fixed')).status, 201, 'a refused save can be tried again');
});

test('a lost connection is an error, and the retry carries the same key', async (t) => {
  const { api } = await import(pathToFileURL(path.join(__dirname, '../../web/src/api.js')));
  const keys = [];
  let up = false;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    keys.push(options.headers['Idempotency-Key']);
    if (!up) throw new TypeError('network');
    return new Response('{}', { status: 201 });
  });
  await assert.rejects(api('/x', { a: 1 }), /may not be saved/);
  up = true;
  await api('/x', { a: 1 });
  await api('/x', { a: 1 });
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[1], keys[2]);
});
