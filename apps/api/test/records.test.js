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
  const { patient } = (await doctor('/patients', { name: 'Test Person', gender: 'unknown', age: 40 })).body;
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


test('observations, medicines, procedures, allergies and immunisations save and list', { skip }, async (t) => {
  const { pool, doctor, path } = await visit(t);
  const made = { text: 'Made-up item' };
  const inputs = {
    observation: { concept: { system: 'http://loinc.org', code: '4548-4' }, value: '7.4', unit: '%' },
    medication: { concept: made, dosage: 'one daily' },
    procedure: { concept: made, performed: '2026-02-01' },
    immunization: { concept: made },
    allergy: { concept: made, reaction: 'rash', severity: 'mild' }
  };
  for (const [kind, body] of Object.entries(inputs)) {
    assert.equal((await doctor(path(kind), body)).status, 201, kind);
    assert.equal((await doctor(path(kind))).body.records.length, 1, kind);
    assert.equal((await pool.query(`select count(*)::int as n from ${kind}`)).rows[0].n, 1, kind);
  }
  const [o] = (await pool.query('select value::float as value, unit, code from observation')).rows;
  assert.deepEqual(o, { value: 7.4, unit: '%', code: '4548-4' });
  const [a] = (await pool.query('select substance, reaction, severity, json_content from allergy')).rows;
  assert.deepEqual([a.substance, a.reaction, a.severity], ['Made-up item', 'rash', 'mild']);
  assert.ok(a.json_content.patient && !a.json_content.subject);
  for (const [kind, body] of [['observation', { concept: made }], ['observation', { concept: made, value: 'high', unit: '%' }],
    ['allergy', { concept: made, severity: 'mild' }], ['medication', { concept: made, prescribed: '2999-01-01' }]]) {
    assert.equal((await doctor(path(kind), body)).status, 400, JSON.stringify(body));
  }
});

test('correct and mark entered-in-error keep the old value in history', { skip }, async (t) => {
  const { pool, doctor, path } = await visit(t);
  const a1c = { system: 'http://loinc.org', code: '4548-4' };
  const { record } = (await doctor(path('observation'), { concept: a1c, value: 9.4, unit: '%', effective: '2026-01-10' })).body;
  const at = `${path('observation')}/${record.id}`;
  assert.equal((await doctor(`${at}/correct`, { value: 7.4 })).status, 400);
  // the code can be retired and the record can still be corrected
  await pool.query('delete from concept_source');
  const fixed = await doctor(`${at}/correct`, { value: 7.4, reason: 'typing mistake' });
  assert.equal(fixed.status, 200);
  const [row] = (await pool.query('select value::float as value, unit, code, effective_date::date::text as day from observation')).rows;
  assert.deepEqual(row, { value: 7.4, unit: '%', code: '4548-4', day: '2026-01-10' });

  assert.equal((await doctor(`${at}/entered-in-error`, { reason: 'wrong patient' })).body.record.resource.status, 'entered-in-error');
  assert.equal((await doctor(`${at}/correct`, { value: 1, reason: 'x' })).status, 409);
  const { history } = (await doctor(`${at}/history`)).body;
  assert.deepEqual(history.map((h) => [h.action, h.reason, h.resource.valueQuantity.value]),
    [['correct', 'typing mistake', 9.4], ['entered-in-error', 'wrong patient', 7.4]]);
  await assert.rejects(pool.query('delete from record_history'), /cannot be changed/);

  const dx = (await doctor(path('diagnosis'), { concept: { text: 'Made-up' } })).body.record;
  const marked = (await doctor(`${path('diagnosis')}/${dx.id}/entered-in-error`, { reason: 'mistake' })).body.record.resource;
  assert.equal(marked.verificationStatus.coding[0].code, 'entered-in-error');
  assert.equal(marked.clinicalStatus, undefined);
});
