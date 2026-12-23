// Claims made in docs/security.md and docs/limits.md that no other test covers.
const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { patientSetup } = require('./patient-setup');
const { testApp } = require('./test-app');
const { createApp } = require('../src/app');

test('every staff path needs a staff sign-in', { skip }, async (t) => {
  const { phr, addPatient, server } = await patientSetup(t);
  const person = await addPatient('patient-sec');
  const base = `/patients/${person.id}`;
  const url = `http://127.0.0.1:${server.address().port}/api`;
  const paths = ['/patients?q=ab', base, `${base}/records/diagnosis`, `${base}/responses`, `${base}/visits`, `${base}/prescriptions`, `${base}/attachments`, `${base}/letters`, `${base}/offers`, `${base}/recent`,
    `${base}/reported`, `${base}/assignments`, `${base}/invite`, `${base}/trends/a/1`, '/forms', '/queue', '/visit-templates', '/concepts?q=ab', '/terminology/sources'];
  for (const path of paths) {
    assert.equal((await fetch(url + path)).status, 401, path);
    // a patient token is not a staff sign-in
    assert.equal((await fetch(url + path, { headers: { authorization: `Bearer ${person.token}` } })).status, 401, path);
  }
  assert.equal((await fetch(`${url}/exports`, { method: 'POST' })).status, 401);
  assert.equal((await phr('/tasks', undefined, 'made-up-token')).status, 401);
});

test('roles limit clinical data; sessions expire; patient sign-in locks', { skip }, async (t) => {
  const { pool, doctor, phr, addPatient } = await patientSetup(t);
  const person = await addPatient('patient-lock');
  const desk = await (await testApp(t)).signIn('frontdesk');
  assert.equal((await desk('/patients?q=ab')).status, 200);
  const stored = JSON.stringify((await pool.query('select * from patient_session, patient_account')).rows);
  assert.ok(!stored.includes(person.token) && !stored.includes('made-up-pass'));

  await pool.query("update patient_session set expires_at = now() - interval '1 minute'");
  assert.equal((await phr('/tasks', undefined, person.token)).status, 401);
  await pool.query("update session set expires_at = now() - interval '1 minute'");
  assert.equal((await doctor('/patients?q=ab')).status, 401);

  const login = (password) => phr('/login', { username: 'patient-lock', password });
  for (let i = 0; i < 5; i++) assert.equal((await login('wrong-password')).status, 401);
  assert.equal((await login('made-up-pass')).status, 401, 'locked');
});

test('a front desk account cannot read clinical data', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  const desk = await signIn('frontdesk');
  const id = (await desk('/patients', { name: 'Synthetic Desk', gender: 'unknown', age: 40 })).body.patient.id;
  for (const path of ['records/diagnosis', 'visits', 'prescriptions', 'attachments', 'letters', 'responses', 'offers', 'recent', 'reported', 'assignments']) {
    assert.equal((await desk(`/patients/${id}/${path}`)).status, 403, path);
  }
  assert.equal((await desk('/exports', { scope: 'all' })).status, 403);
});

test('the secure cookie can be switched on and a server error says nothing about the database', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t, { EMR_SECURE_COOKIE: 'on' });
  const admin = await signIn('admin');
  const server = createApp({ pool, env: { EMR_SECURE_COOKIE: 'on' } }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const login = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'test-admin', password: 'made-up-pass' })
  });
  assert.match(login.headers.get('set-cookie'), /Secure/);
  t.mock.method(console, 'error', () => {});
  await pool.query('alter table form_definition rename to gone');
  const broken = await admin('/forms');
  assert.deepEqual([broken.status, broken.body], [500, { error: 'server error' }]);
});
