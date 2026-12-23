const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('counts match the test data, and errors and other days are left out', { skip }, async (t) => {
  const { signIn, pool } = await testApp(t);
  const admin = await signIn('admin');
  const add = async (name, gender, age) => (await admin('/patients', { name, gender, age })).body.patient.id;
  const a = await add('Synthetic One', 'female', 30);
  const b = await add('Synthetic Two', 'male', 70);
  const dx = (id, patient, onset, extra = {}) => pool.query(
    'insert into diagnosis (fhir_resource_id, patient_id, code, code_system, onset_date, json_content) values ($1, $2, $3, $4, $5, $6)',
    [id, patient, 'DEMO-1', 'demo', onset, { code: { text: 'Demo condition' }, ...extra }]
  );
  const today = new Date().toISOString().slice(0, 10);
  await dx('d1', a, today);
  await dx('d2', a, today);
  await dx('d3', b, today, { verificationStatus: { coding: [{ code: 'entered-in-error' }] } });
  await dx('d4', b, '2001-01-01');
  await pool.query(
    "insert into encounter (fhir_resource_id, patient_id, encounter_type, start_date, json_content) values ('e1', $1, 'AMB', now(), '{}')", [a]
  );

  const { body } = await admin(`/reports?from=${today}&to=${today}`);
  assert.deepEqual(body.diagnoses, [{ system: 'demo', code: 'DEMO-1', name: 'Demo condition', gender: 'female', ageBand: '15-49', patients: 1 }]);
  const count = (group, item) => body.operational.find((r) => r.group === group && r.item === item)?.count;
  assert.equal(count('New patients', 'registered'), 2);
  assert.equal(count('Visits', 'AMB'), 1);
  assert.equal(count('Admissions', 'admitted'), 0);
  assert.deepEqual(body.immunisations, []);
  assert.equal((await admin(`/reports?from=${today}&to=2001-01-01`)).status, 400);
  assert.equal((await (await signIn('nurse'))(`/reports?from=${today}&to=${today}`)).status, 403);
});
