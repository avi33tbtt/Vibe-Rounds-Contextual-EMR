const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { wardSetup } = require('./ward-setup');

test('an occupied bed cannot be assigned, by admission or transfer', { skip }, async (t) => {
  const { doctor, nurse, admin, patient, beds, admit } = await wardSetup(t);
  const other = (await doctor('/patients', { name: 'Synthetic Second', gender: 'male', age: 30 })).body.patient.id;
  assert.equal((await doctor('/wards', { name: 'x' })).status, 403);
  const id = await admit();
  const second = (bedId) => doctor('/inpatient', { patientId: other, bedId, reason: 'observation' });
  assert.equal((await second(beds[0])).status, 409);
  assert.equal((await second(beds[1])).status, 201);
  assert.equal((await nurse(`/inpatient/${id}/transfer`, { bedId: beds[1], reason: 'nearer the desk' })).status, 409);
  assert.equal((await doctor('/inpatient', { patientId: patient, bedId: beds[1], reason: 'twice' })).status, 409);
  const [ward] = (await admin('/wards')).body.wards;
  assert.deepEqual(ward.beds.map((b) => b.occupied), [true, true]);
  assert.equal((await doctor('/merges', { sourceId: patient, targetId: other, reason: 'same' })).status, 409);
});
