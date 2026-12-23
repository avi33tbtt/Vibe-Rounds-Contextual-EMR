const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('registration checks required fields, gives a facility number and a card', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  const desk = await signIn('frontdesk');
  const full = { name: 'Synthetic Person', gender: 'female', birthDate: '1980-02-03' };
  for (const missing of [{ name: ' ' }, { gender: '' }, { birthDate: '' }, { birthDate: '', age: 200 }, { birthDate: '2999-01-01' }]) {
    assert.equal((await desk('/patients', { ...full, ...missing })).status, 400, JSON.stringify(missing));
  }
  assert.equal(Number((await pool.query('select count(*) from patient')).rows[0].count), 0);

  const one = (await desk('/patients', full)).body.patient;
  const two = (await desk('/patients', { name: 'Synthetic Elder', gender: 'male', age: 70 })).body.patient;
  assert.match(one.mrn, /^MRN\d+$/);
  assert.notEqual(one.mrn, two.mrn);
  assert.equal(two.birthEstimated, true);
  const { card } = (await desk(`/patients/${two.id}/card`)).body;
  assert.equal(card.number, two.mrn);
  assert.equal(card.born, `about ${new Date().getUTCFullYear() - 70}`);
});
