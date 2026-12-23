const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');

test('a diabetes diagnosis offers the DM2 form until it is dismissed', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  await loadDemo(pool);
  const admin = await signIn('admin');
  await admin('/forms', { text });
  const doctor = await signIn('doctor');
  const add = async () => (await doctor('/patients', { name: 'Test Person', gender: 'unknown', age: 40, confirmNew: true })).body.patient.id;
  const [id, other] = [await add(), await add()];
  const offers = async (p) => (await doctor(`/patients/${p}/offers`)).body.offers;
  assert.deepEqual(await offers(id), []);

  const concept = { system: 'http://snomed.info/sct', code: '44054006' };
  const record = (await doctor(`/patients/${id}/records/diagnosis`, { concept })).body.record;
  await doctor(`/patients/${other}/records/diagnosis`, { concept });
  assert.deepEqual((await offers(id)).map((o) => [o.formId, o.because.length]), [['dm2-monitoring', 1]]);
  assert.equal((await pool.query('select count(*)::int as n from form_response')).rows[0].n, 0);
  // an older version arriving later does not take over
  await admin('/forms', { text: text.replace('"0.1.0"', '"0.0.9"') });
  assert.equal((await offers(id))[0].version, '0.1.0');

  assert.equal((await doctor(`/patients/${id}/offers/dm2-monitoring/dismiss`, {})).status, 200);
  assert.deepEqual(await offers(id), []);
  assert.equal((await offers(other)).length, 1);
  assert.equal((await doctor(`/patients/${id}/offers/nothing/dismiss`, {})).status, 404);

  await doctor(`/patients/${other}/records/diagnosis/${(await doctor(`/patients/${other}/records/diagnosis`)).body.records[0].id}/entered-in-error`, { reason: 'mistake' });
  assert.deepEqual(await offers(other), []);
  assert.ok(record.id);
});
