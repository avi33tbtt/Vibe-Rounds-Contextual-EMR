const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

const RXNORM = 'http://www.nlm.nih.gov/research/umls/rxnorm';
const metformin = { concept: { system: RXNORM, code: '861007' }, dose: 1, unit: 'tablet', route: 'oral', frequency: 'twice a day', days: 30, instructions: 'with food' };

test('the printed copy matches the record, and neither can be edited', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  await loadDemo(pool);
  const doctor = await signIn('doctor');
  const nurse = await signIn('nurse');
  const patient = (await doctor('/patients', { name: 'Synthetic Rx', gender: 'female', age: 60 })).body.patient.id;
  const base = `/patients/${patient}`;
  const rx = `${base}/prescriptions`;

  assert.equal((await nurse(rx, { items: [metformin] })).status, 403);
  for (const missing of ['dose', 'unit', 'route', 'frequency', 'days']) {
    assert.equal((await doctor(rx, { items: [metformin, { ...metformin, [missing]: '' }] })).status, 400, missing);
  }
  assert.equal(Number((await pool.query('select count(*) from medication')).rows[0].count), 0, 'nothing half saved');

  const made = await doctor(rx, { items: [metformin, { ...metformin, concept: { text: 'Local cough syrup' }, unit: 'mL', dose: 5 }] });
  assert.equal(made.status, 201);
  const paper = (await doctor(`${rx}/${made.body.prescription.id}/print`)).body;
  const records = (await doctor(`${base}/records/medication`)).body.records;
  assert.deepEqual(
    paper.prescription.items.map((i) => [i.recordId, i.medicine, i.text]).sort(),
    records.map((r) => [r.id, r.resource.medicationCodeableConcept.text, r.resource.dosage[0].text]).sort()
  );
  assert.equal(paper.prescription.items[0].text, '1 tablet, oral, twice a day, for 30 days, with food');

  const record = `${base}/records/medication/${records[0].id}`;
  assert.equal((await doctor(`${record}/correct`, { dosage: 'other', reason: 'x' })).status, 409);
  assert.equal((await doctor(`${record}/entered-in-error`, { reason: 'x' })).status, 409);
  await assert.rejects(pool.query("update prescription set items = '[]'"), /cannot be changed/);
  await assert.rejects(pool.query('delete from prescription'), /cannot be removed/);

  const cancel = `${rx}/${made.body.prescription.id}/cancel`;
  assert.equal((await doctor(cancel, {})).status, 400);
  assert.equal((await doctor(cancel, { reason: 'wrong patient' })).status, 200);
  assert.equal((await doctor(cancel, { reason: 'again' })).status, 409);
  assert.equal((await doctor(`${rx}/${made.body.prescription.id}/print`)).status, 409);
  const after = (await doctor(`${base}/records/medication`)).body.records;
  assert.ok(after.every((r) => r.resource.status === 'entered-in-error'));
});
