const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { skip } = require('./test-db');
const { seeded } = require('./export-data');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');

test('each blood pressure value leaves as one row of its own', { skip }, async (t) => {
  const { signIn, doctor, patient } = await seeded(t);
  await (await signIn('admin'))('/forms', { text });
  await doctor(`/patients/${patient.id}/responses`, { formId: 'dm2-monitoring', version: '0.1.0', answers: { sbp: '141', dbp: '87' } });
  const { body } = await doctor('/exports', { scope: 'all', format: 'bundle' });
  const all = body.entry.map((e) => e.resource);
  assert.ok(!all.some((r) => r.component));
  const rows = all.filter((r) => [141, 87].includes(r.valueQuantity?.value));
  assert.deepEqual(rows.map((r) => [r.code.coding[0].code, r.valueQuantity.value]), [['8480-6', 141], ['8462-4', 87]]);
});
