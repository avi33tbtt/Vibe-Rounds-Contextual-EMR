const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { testDb, skip } = require('./test-db');
const { createApp } = require('../src/app');
const { createUser } = require('../src/auth/users');

test('upload, load, replace and remove; a saved record does not change', { skip }, async (t) => {
  const pool = await testDb(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-routes-'));
  const server = createApp({ pool, env: { EMR_TERMINOLOGY_DIR: dir } }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const root = `http://127.0.0.1:${server.address().port}/api`;
  const base = `${root}/terminology`;
  await createUser(pool, { username: 'boss', password: 'made-up-pass', role: 'admin' });
  const login = await globalThis.fetch(`${root}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'boss', password: 'made-up-pass' })
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const fetch = (url, options = {}) => globalThis.fetch(url, { ...options, headers: { ...options.headers, cookie } });
  const upload = (name, body, type = 'application/octet-stream') =>
    fetch(`${base}/files?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': type }, body });
  const load = async (body) => {
    const res = await fetch(`${base}/load`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(res.status, 202);
    for (;;) {
      const { job } = await (await fetch(`${base}/job`)).json();
      if (job.status !== 'running') return job;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  const sources = async () => (await (await fetch(`${base}/sources`)).json()).sources;

  assert.equal((await upload('v1.csv', 'code,name\nA,Old name\nB,Going away\n')).status, 201);
  assert.equal((await upload('v2.csv', 'code,name\nA,New name\n')).status, 201);
  assert.equal((await upload('v1.csv', 'x')).status, 409);
  assert.equal((await upload('../x.csv', 'x')).status, 400);
  assert.equal((await upload('text.csv', 'x', 'text/plain')).status, 415);
  const { files } = await (await fetch(`${base}/files`)).json();
  assert.deepEqual(files.map((f) => [f.name, f.type]), [['v1.csv', 'csv'], ['v2.csv', 'csv']]);

  const options = { type: 'csv', system: 'urn:t', release: '1' };
  assert.equal((await load({ ...options, file: 'v1.csv' })).status, 'done');
  // stands in for a clinical row, which copies system, code, display and source (tables come in E1.1)
  await pool.query(`create table saved as select c.system, c.code, c.display, s.release
    from concept c join concept_source s on s.id = c.source_id`);
  const saved = async () => (await pool.query('select * from saved order by code')).rows;
  const before = await saved();

  assert.match((await load({ ...options, file: 'v2.csv' })).error, /replace/i);
  assert.equal((await load({ ...options, file: 'v2.csv', release: '2', replace: true })).status, 'done');
  const [source] = await sources();
  assert.deepEqual([source.release, source.concepts], ['2', 1]);
  assert.deepEqual(await saved(), before);

  assert.equal((await fetch(`${base}/sources/${source.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await fetch(`${base}/sources/${source.id}`, { method: 'DELETE' })).status, 404);
  assert.deepEqual(await sources(), []);
  assert.deepEqual(await saved(), before);
});
