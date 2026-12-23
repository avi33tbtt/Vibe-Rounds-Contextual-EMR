const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('hours make slots and a slot is booked once', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  const admin = await signIn('admin');
  const desk = await signIn('frontdesk');
  const doctor = await signIn('doctor');
  const doctorId = (await desk('/appointments/doctors')).body.doctors[0].id;
  const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const weekday = new Date(day).getUTCDay();
  const hours = { weekday, start: '09:00', end: '10:00', slotMinutes: 20 };
  const at = `/appointments/doctors/${doctorId}`;
  assert.equal((await desk(`${at}/schedule`, hours)).status, 403);
  assert.equal((await doctor(`${at}/schedule`, hours)).status, 201);
  assert.equal((await admin(`${at}/schedule`, { ...hours, start: '09:30', end: '11:00' })).status, 409, 'overlap');
  const add = async (name) => (await desk('/patients', { name, gender: 'other', age: 30 })).body.patient.id;
  const [one, two] = [await add('Synthetic A'), await add('Synthetic B')];
  const book = (patientId, time) => desk('/appointments', { patientId, doctorId, day, time });

  assert.equal((await book(one, '09:10')).status, 400, 'not a slot');
  const both = await Promise.all([book(one, '09:00'), book(two, '09:00')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  const view = (await desk(`${at}/day/${day}`)).body;
  assert.deepEqual(view.slots.map((s) => [s.time, s.free]), [['09:00', false], ['09:20', true], ['09:40', true]]);
  assert.equal((await desk(`/appointments/${view.appointments[0].id}/cancel`, {})).status, 200);
  assert.equal((await book(two, '09:00')).status, 201, 'freed');
  assert.equal((await book(two, '09:00')).status, 409);
  assert.equal((await desk('/appointments', { patientId: one, doctorId, day: '2020-01-01', time: '09:00' })).status, 400);

  // hours changed after booking cannot open a second booking over the first
  const [{ id }] = (await desk(`${at}/schedule`)).body.schedule;
  await doctor(`${at}/schedule/${id}/remove`, {});
  await doctor(`${at}/schedule`, { ...hours, start: '08:50' });
  assert.equal((await book(one, '08:50')).status, 409);
  assert.equal(Number((await pool.query("select count(*) from appointment where status = 'booked'")).rows[0].count), 1);
});
