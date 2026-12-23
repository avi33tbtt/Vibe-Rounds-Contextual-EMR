const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

async function setup(t) {
  const { pool, signIn } = await testApp(t);
  await loadDemo(pool);
  const doctor = await signIn('doctor');
  const patient = (await doctor('/patients', { name: 'Synthetic Visit', gender: 'other', age: 50 })).body.patient.id;
  const base = `/patients/${patient}`;
  const start = async () => `${base}/visits/${(await doctor(`${base}/visits`, {})).body.id}`;
  return { pool, signIn, doctor, patient, base, start };
}

test('a visit holds vitals and a note, and a changed vital keeps the earlier value', { skip }, async (t) => {
  const { pool, signIn, doctor, base, start } = await setup(t);
  const nurse = await signIn('nurse');
  const visit = await start();
  assert.equal((await nurse(`${visit}/vitals`, { vitals: { sbp: '140', dbp: 90, pulse: '' } })).status, 200);
  assert.equal((await nurse(`${visit}/note`, { plan: 'x' })).status, 403);
  assert.equal((await doctor(`${visit}/note`, { complaint: ' review ', plan: 'Return in 3 months' })).status, 200);
  await doctor(`${visit}/vitals`, { vitals: { sbp: 132, dbp: 90 } });

  const read = (await doctor(visit)).body;
  assert.equal(read.visit.complaint, 'review');
  assert.deepEqual([read.vitals.sbp.value, read.vitals.dbp.value, read.vitals.pulse], [132, 90, undefined]);
  const rows = (await pool.query("select code, json_content -> 'encounter' ->> 'reference' as visit from observation")).rows;
  assert.equal(rows.length, 2, 'the change corrected the row, it did not add one');
  assert.ok(rows.every((r) => r.code && r.visit === `Encounter/${visit.split('/').pop()}`));
  assert.equal((await doctor(`${base}/records/observation/${read.vitals.sbp.id}/history`)).body.history[0].resource.valueQuantity.value, 140);
  assert.equal((await doctor(`${base}/visits`)).body.visits[0].plan, 'Return in 3 months');
});

test('wrong vitals save nothing and another patient cannot reach the visit', { skip }, async (t) => {
  const { pool, signIn, doctor, start } = await setup(t);
  const visit = await start();
  assert.equal((await doctor(`${visit}/vitals`, { vitals: { sbp: 120, spo2: 400 } })).status, 400);
  assert.equal(Number((await pool.query('select count(*) from observation')).rows[0].count), 0);
  const other = (await doctor('/patients', { name: 'Synthetic Other', gender: 'other', age: 20 })).body.patient.id;
  assert.equal((await doctor(`/patients/${other}/visits/${visit.split('/').pop()}`)).status, 404);
  assert.equal((await (await signIn('frontdesk'))(visit)).status, 403);
});

test('an amendment keeps the signed version', { skip }, async (t) => {
  const { pool, signIn, doctor, base, start } = await setup(t);
  const nurse = await signIn('nurse');
  const visit = await start();
  assert.equal((await doctor(`${visit}/sign`, {})).status, 400, 'nothing to sign');
  await doctor(`${visit}/vitals`, { vitals: { sbp: 150 } });
  await doctor(`${visit}/note`, { plan: 'first plan' });
  assert.equal((await nurse(`${visit}/sign`, {})).status, 403);
  assert.equal((await doctor(`${visit}/amend`, { plan: 'x', reason: 'r', version: 0 })).status, 409, 'not signed yet');
  assert.equal((await doctor(`${visit}/sign`, {})).status, 200);

  assert.equal((await doctor(`${visit}/sign`, {})).status, 409);
  assert.equal((await doctor(`${visit}/note`, { plan: 'overwrite' })).status, 409);
  assert.equal((await nurse(`${visit}/vitals`, { vitals: { sbp: 100 } })).status, 409);
  assert.equal((await doctor(`${visit}/amend`, { plan: 'second plan', version: 1 })).status, 400, 'no reason');
  assert.equal((await doctor(`${visit}/amend`, { plan: 'second plan', reason: 'wrong dose written', version: 1 })).status, 200);
  assert.equal((await doctor(`${visit}/amend`, { plan: 'third', reason: 'late', version: 1 })).status, 409, 'read an old version');

  const { versions } = (await doctor(`${visit}/versions`)).body;
  assert.deepEqual(versions.map((v) => [v.version, v.content.plan, v.reason]), [[1, 'first plan', null], [2, 'second plan', 'wrong dose written']]);
  assert.equal(versions[0].content.vitals.sbp, 150);
  await assert.rejects(pool.query("update visit_note_version set content = '{}'"), /cannot be changed/);
  await assert.rejects(pool.query('delete from visit_note_version'), /cannot be changed/);
  const [encounter] = (await doctor(`${base}/records/encounter`)).body.records;
  assert.equal(encounter.resource.status, 'finished');
  assert.ok(encounter.resource.period.end);
});

test('templates are shared and removed only by the writer', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  const doctor = await signIn('doctor');
  const nurse = await signIn('nurse');
  const made = await doctor('/visit-templates', { name: 'Diabetes review', plan: 'Review in 3 months' });
  assert.equal(made.status, 201);
  assert.equal((await doctor('/visit-templates', { name: 'Diabetes review', plan: 'x' })).status, 409);
  assert.equal((await doctor('/visit-templates', { name: 'Empty' })).status, 400);
  assert.equal((await nurse('/visit-templates', { name: 'No', plan: 'x' })).status, 403);
  assert.equal((await doctor('/visit-templates')).body.templates[0].plan, 'Review in 3 months');
  assert.equal((await doctor(`/visit-templates/${made.body.id}/remove`, {})).status, 200);
  assert.equal((await doctor(`/visit-templates/${made.body.id}/remove`, {})).status, 404);
});
