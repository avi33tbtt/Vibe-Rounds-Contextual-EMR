const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { patientClient } = require('./patient-client');

test('an invite works once, expires, and gives a sign-in', { skip }, async (t) => {
  const { pool, signIn, server } = await testApp(t);
  const doctor = await signIn('doctor');
  const patient = patientClient(server);
  const id = (await doctor('/patients', { name: 'Test Person', gender: 'unknown', age: 40 })).body.patient.id;
  const invite = async () => (await doctor(`/patients/${id}/invite`, {})).body.code;
  const account = { username: 'made-up', password: 'made-up-pass' };

  const old = await invite();
  const code = await invite();
  assert.equal((await patient('/join', { code: old, ...account })).status, 401, 'replaced');
  const joined = await patient('/join', { code, ...account });
  assert.equal(joined.status, 201);
  assert.ok(joined.body.token);
  assert.equal((await patient('/join', { code, username: 'someone-else', password: 'made-up-pass' })).status, 401, 'used');

  const late = await invite();
  await pool.query("update patient_invite set expires_at = now() - interval '1 minute' where used_at is null");
  assert.equal((await patient('/join', { code: late, ...account })).status, 401, 'expired');

  assert.equal((await patient('/login', account)).status, 200);
  assert.equal((await patient('/login', { ...account, password: 'wrong-password' })).status, 401);
  const stored = JSON.stringify((await pool.query('select * from patient_invite, patient_account')).rows);
  assert.ok(!stored.includes(code) && !stored.includes(account.password));
});
