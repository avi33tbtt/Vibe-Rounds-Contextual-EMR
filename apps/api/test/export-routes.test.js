const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { seeded, NAME } = require('./export-data');

test('exports chosen patients and logs each export', { skip }, async (t) => {
  const { pool, signIn, doctor, patient } = await seeded(t);
  const other = (await doctor('/patients', { name: 'Other Person', gender: 'unknown', age: 40 })).body.patient;
  const run = (body, call = doctor) => call('/exports', { format: 'bundle', ...body });
  const people = (res) => res.body.entry.filter((e) => e.resource.resourceType === 'Patient').length;

  assert.equal(people(await run({ scope: 'all' })), 2);
  assert.equal(people(await run({ scope: 'selected', patientIds: [other.id] })), 1);
  const dm = await run({ scope: 'diagnosis', codes: [{ system: 'http://snomed.info/sct', code: '44054006' }] });
  assert.equal(people(dm), 1);
  assert.ok(!JSON.stringify(dm.body).includes(NAME) && !JSON.stringify(dm.body).includes(patient.id));

  assert.equal((await run({ scope: 'selected', patientIds: ['nobody'] })).status, 400);
  assert.equal((await run({ scope: 'diagnosis', codes: [{ system: 'x', code: '1' }] })).status, 400);
  assert.equal((await run({ scope: 'all' }, await signIn('nurse'))).status, 403);

  const { rows } = await pool.query("select username, detail from audit_log where action = 'export' order by id");
  assert.deepEqual(rows.map((r) => [r.username, r.detail.scope, r.detail.patients]),
    [['test-doctor', 'all', 2], ['test-doctor', 'selected', 1], ['test-doctor', 'diagnosis', 1]]);
});
