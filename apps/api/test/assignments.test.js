const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');

test('a doctor assigns and stops only fields meant for patients', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  await (await signIn('admin'))('/forms', { text });
  const doctor = await signIn('doctor');
  const id = (await doctor('/patients', { name: 'Test Person', gender: 'unknown', age: 40 })).body.patient.id;
  const at = `/patients/${id}/assignments`;
  const assign = (fieldIds, more, call = doctor) =>
    call(at, { formId: 'dm2-monitoring', version: '0.1.0', fieldIds, frequency: 'daily', ...more });

  assert.equal((await assign(['fpg', 'hba1c'])).status, 400, 'hba1c is not for patients');
  assert.equal((await doctor(at)).body.assignments.length, 0);
  assert.equal((await assign(['fpg'], { start: '2027-01-01', end: '2026-01-01' })).status, 400);
  assert.equal((await assign(['fpg'], {}, await signIn('nurse'))).status, 403);
  assert.equal((await assign(['fpg', 'weight'])).status, 201);
  assert.equal((await assign(['fpg'])).status, 409);
  const [first] = (await doctor(at)).body.assignments;
  assert.equal((await doctor(`${at}/${first.id}/stop`, {})).status, 200);
  assert.equal((await doctor(`${at}/${first.id}/stop`, {})).status, 404);
  assert.equal((await assign(['fpg'])).status, 201);
});
