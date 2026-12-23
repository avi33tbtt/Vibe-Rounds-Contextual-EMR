const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { patientSetup } = require('./patient-setup');
const { testApp } = require('./test-app');
const { readResources } = require('../src/export/resources');

test('a likely duplicate is warned about and can still be registered', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  const desk = await signIn('frontdesk');
  const person = { name: 'Synthetic  Twin', gender: 'female', birthDate: '1990-04-04', phone: '000111' };
  await desk('/patients', person);
  const again = await desk('/patients', { ...person, name: ' synthetic twin ' });
  assert.equal(again.status, 409);
  assert.equal(again.body.matches.length, 1);
  assert.equal((await desk('/patients', { ...person, confirmNew: true })).status, 201);
  assert.equal((await desk('/patients', { ...person, name: 'Someone Else', phone: '999' })).status, 201);
  assert.equal((await desk('/merges')).status, 403);
});

test('a merge moves everything, stays traceable and can be undone', { skip }, async (t) => {
  const { pool, doctor, phr, addPatient } = await patientSetup(t);
  const source = await addPatient('patient-source');
  const target = await addPatient('patient-target', ['fpg']);
  await doctor(`/patients/${source.id}/responses`, { formId: 'dm2-monitoring', version: '0.1.0', answers: { fpg: 120, weight: 70 } });
  await phr('/submit', { entries: [{ id: 'merge-entry-1', assignmentId: source.task('weight'), value: 71, effective: new Date().toISOString() }] }, source.token);
  const observation = (await pool.query('select fhir_resource_id as id from observation where patient_id = $1 limit 1', [source.id])).rows[0].id;
  await doctor(`/patients/${source.id}/records/observation/${observation}/correct`, { value: 125, reason: 'slip' });

  const snapshot = async () => (await pool.query(
    `select 'o' as t, fhir_resource_id as id, patient_id, json_content::text as more from observation
     union all select 'r', id, patient_id, answers::text from form_response
     union all select 'a', id::text, patient_id, (stopped_at is null)::text from assignment
     union all select 'e', entry_id, patient_id, sent::text from patient_entry order by 1, 2`
  )).rows;
  const before = await snapshot();
  const merged = await doctor('/merges', { sourceId: source.id, targetId: target.id, reason: 'same person' });
  assert.equal(merged.status, 201);
  assert.ok((await snapshot()).every((r) => r.patient_id === target.id));
  const moved = await readResources(pool, [target.id]);
  assert.ok(moved.every((r) => r.resourceType === 'Patient' || (r.subject || r.patient).reference === `Patient/${target.id}`));
  assert.equal((await readResources(pool, null)).filter((r) => r.resourceType === 'Patient').length, 1);
  assert.equal((await doctor(`/patients/${target.id}/records/observation/${observation}/history`)).body.history.length, 1);
  assert.equal((await doctor(`/patients/${source.id}`)).status, 409);
  assert.equal((await doctor(`/patients/${source.id}/records/diagnosis`, { concept: { text: 'x' } })).status, 409);
  assert.equal((await phr('/tasks', undefined, source.token)).status, 401);
  assert.equal((await phr('/login', { username: 'patient-source', password: 'made-up-pass' })).status, 401);
  assert.equal((await doctor('/merges')).body.merges[0].reason, 'same person');
  await assert.rejects(pool.query("update form_response set answers = '{}'"), /cannot be changed/);
  await assert.rejects(pool.query('update form_response set patient_id = $1', [source.id]), /cannot be changed/);

  assert.equal((await doctor(`/merges/${merged.body.id}/undo`, {})).status, 200);
  assert.deepEqual(await snapshot(), before);
  assert.equal((await phr('/login', { username: 'patient-source', password: 'made-up-pass' })).status, 200);
  assert.equal((await doctor(`/merges/${merged.body.id}/undo`, {})).status, 404);
});
