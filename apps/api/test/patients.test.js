const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('add, search and open synthetic patients', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  const desk = await signIn('frontdesk');
  const added = await desk('/patients', { name: 'Test Person One', gender: 'female', birthDate: '1970-05-17', phone: '000-111' });
  assert.equal(added.status, 201);
  await desk('/patients', { name: 'Test Person Two', gender: 'unknown', age: 40 });
  const { id, mrn } = added.body.patient;
  const names = async (q) => (await desk(`/patients?q=${encodeURIComponent(q)}`)).body.patients.map((p) => p.name);
  assert.deepEqual(await names('person'), ['Test Person One', 'Test Person Two']);
  assert.deepEqual(await names(mrn), ['Test Person One']);
  assert.deepEqual(await names('%%'), []);
  assert.equal((await desk(`/patients/${id}`)).body.patient.birthDate, '1970-05-17');
  assert.equal((await desk('/patients/none')).status, 404);
  for (const bad of [{}, { name: 'X', birthDate: '2001-02-30' }, { name: 'X', birthDate: '2999-01-01' }, { name: 'X', gender: 'n' }]) {
    assert.equal((await desk('/patients', bad)).status, 400, JSON.stringify(bad));
  }
  const clinical = JSON.stringify((await pool.query('select * from patient')).rows);
  assert.ok(!clinical.includes('Test Person') && !clinical.includes('000-111'), 'no identity in the clinical table');
  const { rows } = await pool.query("select count(*)::int as n from audit_log where action in ('patient.add', 'patient.open')");
  assert.equal(rows[0].n, 3);
});
