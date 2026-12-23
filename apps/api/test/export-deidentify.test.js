const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { seeded, NAME, PHONE, BIRTH, FREE } = require('./export-data');
const { readResources } = require('../src/export/resources');
const { deidentify, loadContext } = require('../src/export/deidentify');

test('the export holds no identifier, free text or full birth date', { skip }, async (t) => {
  const { pool, patient, add } = await seeded(t);
  await add('observation', { concept: { system: 'http://loinc.org', code: '4548-4' }, value: '6', unit: NAME });
  const raw = await readResources(pool);
  const out = deidentify(raw, await loadContext(pool));
  const file = JSON.stringify(out);
  for (const secret of [NAME, 'Testperson', PHONE, BIRTH, FREE, patient.id, patient.mrn, ...raw.map((r) => r.id)]) {
    assert.ok(!file.includes(secret), `found ${secret}`);
  }
  assert.equal(out.length, raw.length);
  assert.equal(out[0].birthDate, '1970');
  const ids = new Set(out.map((r) => r.id));
  for (const r of out.slice(1)) {
    assert.equal((r.subject || r.patient).reference, `Patient/${out[0].id}`);
    if (r.encounter) assert.ok(ids.has(r.encounter.reference.split('/')[1]));
  }
  // the same ids every time
  assert.deepEqual(deidentify(raw, await loadContext(pool)), out);
});
