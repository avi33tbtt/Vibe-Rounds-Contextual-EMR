const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

const DM2 = { system: 'http://snomed.info/sct', code: '44054006' };

async function visit(t) {
  const { pool, signIn } = await testApp(t);
  await loadDemo(pool);
  const doctor = await signIn('doctor');
  const { patient } = (await doctor('/patients', { name: 'Test Person' })).body;
  const path = (kind) => `/patients/${patient.id}/records/${kind}`;
  return { pool, signIn, doctor, patient, path };
}

test('a visit and a diagnosis are saved with code system and FHIR json', { skip }, async (t) => {
  const { pool, signIn, doctor, patient, path } = await visit(t);
  const seen = await doctor(path('encounter'), { start: '2026-01-05T09:30:00+05:45' });
  assert.equal(seen.status, 201);
  const encounterId = seen.body.record.id;
  assert.equal((await doctor(path('diagnosis'), { concept: DM2, onset: '2020-03-01', encounterId })).status, 201);

  const [row] = (await pool.query('select *, onset_date::text as onset from diagnosis')).rows;
  assert.deepEqual([row.code, row.code_system, row.onset], [DM2.code, DM2.system, '2020-03-01']);
  const r = row.json_content;
  assert.deepEqual([r.resourceType, r.subject.reference, r.encounter.reference],
    ['Condition', `Patient/${patient.id}`, `Encounter/${encounterId}`]);
  assert.equal(r.code.coding[0].extension[0].valueString, 'demo');
  assert.ok(r.code.coding[0].display);
  const start = (await pool.query('select start_date::text as s from encounter')).rows[0].s;
  assert.equal(start, '2026-01-05 03:45:00');

  const free = await doctor(path('diagnosis'), { concept: { text: 'Made-up complaint' } });
  assert.deepEqual(free.body.record.resource.code, { text: 'Made-up complaint' });
  assert.equal((await doctor(path('diagnosis'))).body.records.length, 2);

  for (const body of [{ concept: { system: DM2.system, code: '000' } }, {}, { concept: DM2, encounterId: 'other' }]) {
    assert.equal((await doctor(path('diagnosis'), body)).status, 400, JSON.stringify(body));
  }
  const nurse = await signIn('nurse');
  assert.equal((await nurse(path('diagnosis'), { concept: DM2 })).status, 403);
  const desk = await signIn('frontdesk');
  assert.equal((await desk(path('diagnosis'))).status, 403);
  assert.equal((await doctor(path('nothing'))).status, 404);
});

