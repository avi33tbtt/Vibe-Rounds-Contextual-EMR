const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { patientSetup } = require('./patient-setup');

test('a patient entry is charted apart from clinic values, with its flags', { skip }, async (t) => {
  const { doctor, phr, addPatient } = await patientSetup(t);
  const person = await addPatient('patient-chart');
  const at = `/patients/${person.id}`;
  await doctor(`${at}/responses`, { formId: 'dm2-monitoring', version: '0.1.0', answers: { fpg: 120 }, effective: '2026-06-01' });
  const sent = await phr('/submit', { entries: [{ id: 'chart-entry-1', assignmentId: person.task('fpg'), value: 320, effective: '2026-06-02' }] }, person.token);
  assert.equal(sent.body.results[0].status, 'saved');

  const fpg = (await doctor(`${at}/trends/dm2-monitoring/0.1.0`)).body.series.find((s) => s.fieldId === 'fpg');
  assert.deepEqual(fpg.points.map((p) => [p.value, Boolean(p.reported), p.flags?.length || 0]), [[120, false, 0], [320, true, 1]]);
  const [entry] = (await doctor(`${at}/reported`)).body.entries;
  assert.equal(entry.flags[0].level, 'warning');
  assert.equal((await doctor(`${at}/recent`)).status, 200);
});
