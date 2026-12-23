const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');

test('trend values come by date with their unit, without entries made in error', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  await (await signIn('admin'))('/forms', { text });
  const doctor = await signIn('doctor');
  const { patient } = (await doctor('/patients', { name: 'Test Person', gender: 'unknown', age: 40 })).body;
  const base = `/patients/${patient.id}`;
  const send = (effective, fpg, unit) => doctor(`${base}/responses`,
    { formId: 'dm2-monitoring', version: '0.1.0', effective, answers: { fpg }, units: unit ? { fpg: unit } : {} });
  await send('2026-03-01', 110);
  await send('2026-01-01', 7, 'mmol/L');
  const wrong = (await send('2026-02-01', 999)).body.response.records[0].id;
  await doctor(`${base}/records/observation/${wrong}/entered-in-error`, { reason: 'mistake' });

  const { series } = (await doctor(`${base}/trends/dm2-monitoring/0.1.0`)).body;
  const fpg = series.find((s) => s.fieldId === 'fpg');
  assert.equal(fpg.unit, 'mg/dL');
  assert.deepEqual(fpg.points, [{ date: '2026-01-01', value: 7, unit: 'mmol/L' }, { date: '2026-03-01', value: 110, unit: 'mg/dL' }]);
  assert.equal((await (await signIn('frontdesk'))(`${base}/trends/dm2-monitoring/0.1.0`)).status, 403);
});
