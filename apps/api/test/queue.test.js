const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('a token moves from waiting to done on the board', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  const desk = await signIn('frontdesk');
  const doctor = await signIn('doctor');
  const doctorId = (await desk('/appointments/doctors')).body.doctors[0].id;
  const add = async (name) => (await desk('/patients', { name, gender: 'other', age: 30 })).body.patient.id;
  const [one, two] = [await add('Synthetic Walk A'), await add('Synthetic Walk B')];

  const both = await Promise.all([desk('/queue', { patientId: one, doctorId }), desk('/queue', { patientId: two })]);
  assert.deepEqual(both.map((r) => r.status), [201, 201]);
  assert.deepEqual(both.map((r) => r.body.number).sort(), [1, 2]);
  assert.equal((await desk('/queue', { patientId: one })).status, 409, 'one open token each');

  const { id } = both[0].body;
  const move = (status) => doctor(`/queue/${id}/status`, { status });
  const seen = async () => (await desk('/queue')).body.tokens.find((token) => token.id === id).status;
  assert.equal((await move('done')).status, 409, 'not before the doctor');
  assert.equal(await seen(), 'waiting');
  assert.equal((await move('with_doctor')).status, 200);
  assert.equal((await move('done')).status, 200);
  assert.equal(await seen(), 'done');
  assert.equal((await move('waiting')).status, 409);
  assert.equal((await desk('/queue', { patientId: one })).status, 201, 'a second visit the same day');
  assert.equal((await desk('/queue', { patientId: 'nobody' })).status, 404);
});

test('a merge carries the token to the kept record', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  const doctor = await signIn('doctor');
  const add = async (name) => (await doctor('/patients', { name, gender: 'other', age: 30, confirmNew: true })).body.patient.id;
  const [source, target] = [await add('Synthetic Source'), await add('Synthetic Target')];
  await doctor('/queue', { patientId: source });
  const merged = await doctor('/merges', { sourceId: source, targetId: target, reason: 'same person' });
  assert.equal((await doctor('/queue')).body.tokens[0].patientId, target);
  await doctor(`/merges/${merged.body.id}/undo`, {});
  assert.equal((await doctor('/queue')).body.tokens[0].patientId, source);
});
