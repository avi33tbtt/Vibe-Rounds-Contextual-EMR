const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('a denied area needs emergency access with a reason, and an admin reviews it', { skip }, async (t) => {
  const { signIn, pool } = await testApp(t);
  const admin = await signIn('admin');
  const doctor = await signIn('doctor');
  const id = (await doctor('/patients', { name: 'Synthetic Access', gender: 'female', age: 40 })).body.patient.id;
  const path = `/patients/${id}/visits`;

  assert.equal((await doctor('/access')).status, 403);
  assert.equal((await doctor('/emergency', { area: 'visits', reason: 'patient collapsed' })).status, 400, 'nothing is denied yet');
  assert.equal((await admin('/access/roles', { role: 'doctor', area: 'visits', allowed: false })).status, 200);
  assert.equal((await admin('/access/roles', { role: 'admin', area: 'visits', allowed: false })).status, 400);
  assert.equal((await doctor(path)).status, 403);
  assert.deepEqual((await doctor('/auth/me')).body.denied, [{ area: 'visits', openUntil: null }]);

  assert.equal((await doctor('/emergency', { area: 'visits' })).status, 400);
  assert.equal((await doctor('/emergency', { area: 'visits', reason: 'short' })).status, 400);
  assert.equal((await doctor('/emergency', { area: 'visits', reason: 'patient collapsed' })).status, 201);
  assert.notEqual((await doctor(path)).status, 403);

  const [open] = (await admin('/access')).body.emergencies;
  assert.deepEqual([open.username, open.reason, open.reviewedBy], ['test-doctor', 'patient collapsed', null]);
  assert.equal((await admin(`/access/emergencies/${open.id}`, {})).status, 400);
  assert.equal((await admin(`/access/emergencies/${open.id}`, { note: 'justified' })).status, 200);
  assert.equal((await admin(`/access/emergencies/${open.id}`, { note: 'again' })).status, 409);

  await pool.query("update emergency_access set expires_at = now() - interval '1 minute'");
  assert.equal((await doctor(path)).status, 403, 'it ends');
  const used = await pool.query("select action from audit_log where action like 'emergency.%'");
  assert.deepEqual([...new Set(used.rows.map((r) => r.action))].sort(), ['emergency.open', 'emergency.review', 'emergency.use']);
});

test('users are added, changed and disabled; a change ends their sessions', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  const admin = await signIn('admin');
  const nurse = await signIn('nurse');
  assert.equal((await admin('/access/users', { username: 'synthetic.user', password: 'made-up-pass', role: 'nurse' })).status, 201);
  const users = (await admin('/access')).body.users;
  const find = (name) => users.find((u) => u.username === name).id;
  assert.equal((await admin(`/access/users/${find('test-admin')}`, { active: false })).status, 400);
  assert.equal((await admin(`/access/users/${find('test-nurse')}`, { active: false })).status, 200);
  assert.equal((await nurse('/auth/me')).status, 401);
});
