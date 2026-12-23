const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');
// a second form asking for the same weight, under another field id
const second = JSON.stringify({
  format: 'vcei-form/1', id: 'weight-check', version: '1.0.0', status: 'draft', title: 'Weight check', contexts: [],
  sections: [{ id: 's', title: 'S', fields: [
    { id: 'mass', label: 'Body weight', code: { system: 'http://loinc.org', code: '29463-7' }, record: 'Observation', type: 'decimal', unit: 'kg' },
    { id: 'note', label: 'Note', record: 'Observation', type: 'string' }
  ] }]
});

test('a shared code is stored once, and a recent value is shown but not saved again', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  await loadDemo(pool);
  const admin = await signIn('admin');
  await admin('/forms', { text });
  await admin('/forms', { text: second });
  const doctor = await signIn('doctor');
  const id = (await doctor('/patients', { name: 'Test Person', gender: 'unknown', age: 40 })).body.patient.id;
  const count = async () => (await pool.query('select count(*)::int as n from observation')).rows[0].n;

  const saved = await doctor(`/patients/${id}/responses/together`, { forms: [
    { formId: 'dm2-monitoring', version: '0.1.0', answers: { weight: '80' } },
    { formId: 'weight-check', version: '1.0.0', answers: { mass: '99', note: 'ok' } }
  ] });
  assert.equal(saved.status, 201);
  assert.equal(await count(), 2);
  const [a, b] = saved.body.responses;
  assert.equal(b.answers.mass, 80);
  assert.equal(b.records.find((r) => r.fieldId === 'mass').id, a.records[0].id);

  const { recent } = (await doctor(`/patients/${id}/recent`)).body;
  const weight = recent['http://loinc.org|29463-7'];
  assert.deepEqual([weight.value, weight.unit, weight.source], [80, 'kg', 'form: Type 2 diabetes monitoring']);
  assert.match(weight.date, /^\d{4}-\d{2}-\d{2}$/);

  await doctor(`/patients/${id}/responses`, { formId: 'weight-check', version: '1.0.0', answers: { note: 'again' } });
  assert.equal(await count(), 3);
});
