const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { parseCsv } = require('../src/admin/import-patients');

test('quoted CSV fields are read whole', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, ""y""","1\n2"\r\n\r\n'), [['a', 'b'], ['x, "y"', '1\n2']]);
});

test('a dry run reports errors and writes nothing; a clean file is written whole', { skip }, async (t) => {
  const { signIn, pool, server } = await testApp(t);
  const admin = await signIn('admin');
  const count = async () => Number((await pool.query('select count(*) from patient_identity')).rows[0].count);
  const good = 'name,gender,age,phone\nSynthetic Import,female,30,000111\nSynthetic Second,male,41,000222\n';
  const bad = `${good}Synthetic Import,female,30,000111\n,male,5,\nSynthetic Short,male\n`;

  for (const write of [false, true]) {
    const res = await admin('/data/patients', { csv: bad, write });
    assert.deepEqual(res.body.errors.map((e) => e.row), [4, 5, 6]);
    assert.equal(res.body.written, 0);
  }
  assert.equal((await admin('/data/patients', { csv: good, write: false })).body.errors.length, 0);
  assert.equal(await count(), 0);
  assert.equal((await admin('/data/patients', { csv: good, write: true })).body.written, 2);
  assert.equal(await count(), 2);
  assert.equal((await admin('/data/patients', { csv: good, write: false })).body.errors.length, 2, 'already registered');
  assert.equal((await admin('/data/patients', { csv: 'nom\nx', write: false })).status, 400);
  assert.equal((await (await signIn('doctor'))('/data/patients', { csv: good, write: false })).status, 403);

  const root = `http://127.0.0.1:${server.address().port}/api`;
  const login = await fetch(`${root}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'test-admin', password: 'made-up-pass' })
  });
  const res = await fetch(`${root}/data/export`, { method: 'POST', headers: { cookie: login.headers.get('set-cookie').split(';')[0] } });
  const text = await res.text();
  const lines = text.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.filter((l) => l.table === 'patient').length, 2);
  assert.equal(lines.filter((l) => l.table === 'patient_identity').length, 2);
  assert.doesNotMatch(text, /password_hash|token_hash|scrypt\$|export_key/);
});
