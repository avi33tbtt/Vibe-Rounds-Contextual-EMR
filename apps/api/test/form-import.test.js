const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');

test('a form is imported with version and checksum; a bad file changes nothing', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  const admin = await signIn('admin');
  const rows = async () => (await pool.query('select form_id, version, checksum, body from form_definition order by id')).rows;
  const checksum = crypto.createHash('sha256').update(text).digest('hex');

  assert.equal((await admin('/forms', { text, checksum })).status, 201);
  assert.equal((await admin('/forms', { text })).status, 200);
  const before = await rows();
  assert.deepEqual(before, [{ form_id: 'dm2-monitoring', version: '0.1.0', checksum, body: text }]);

  const form = JSON.parse(text);
  const changed = JSON.stringify({ ...form, title: 'Changed' });
  for (const [body, status] of [
    [{ text: '{' }, 400],
    [{ text: JSON.stringify({ ...form, version: '0.2.0', script: 'x' }) }, 400],
    [{ text: JSON.stringify({ ...form, format: 'vcei-form/9' }) }, 400],
    [{ text: JSON.stringify({ ...form, version: '0.2.0' }), checksum }, 400],
    [{ text: changed }, 409],
    [{}, 400]
  ]) {
    assert.equal((await admin('/forms', body)).status, status, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await rows(), before);
  }

  assert.equal((await admin('/forms', { text: JSON.stringify({ ...form, version: '0.2.0' }) })).status, 201);
  assert.deepEqual((await rows())[0], before[0]);
  const doctor = await signIn('doctor');
  assert.equal((await doctor('/forms')).body.forms.length, 2);
  assert.equal((await doctor('/forms', { text })).status, 403);
});

test('a doctor reads one imported version of a form', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  await (await signIn('admin'))('/forms', { text });
  const doctor = await signIn('doctor');
  const got = await doctor('/forms/dm2-monitoring/0.1.0');
  assert.deepEqual(got.body.form, JSON.parse(text));
  assert.equal((await doctor('/forms/dm2-monitoring/9.9.9')).status, 404);
});
