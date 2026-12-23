const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('expired or missing stock is refused and the earliest expiry goes first', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  const doctor = await signIn('doctor');
  const admin = await signIn('admin');
  const nurse = await signIn('nurse');
  const patient = (await doctor('/patients', { name: 'Synthetic Pharmacy', gender: 'female', age: 33 })).body.patient.id;
  const item = { concept: { text: 'Synthetic medicine' }, dose: 1, unit: 'tablet', route: 'oral', frequency: 'once a day', days: 5 };
  const rx = (await doctor(`/patients/${patient}/prescriptions`, { items: [item] })).body.prescription.id;
  const give = (quantity, extra = {}) => nurse(`/pharmacy/prescriptions/${rx}/dispense`, { line: 0, quantity, ...extra });
  const receive = (batchNo, expiry, quantity) => admin('/pharmacy/stock', { medicine: 'synthetic medicine', batchNo, expiry, quantity });
  assert.equal((await give(1)).status, 409, 'nothing in stock');
  assert.equal((await receive('old', '2000-01-01', 5)).status, 409);
  await pool.query("insert into stock_batch (medicine, batch_no, expiry, remaining) values ('Synthetic medicine', 'stale', '2000-01-01', 100)");
  assert.equal((await give(1)).status, 409, 'only expired stock');
  await receive('late', '2999-01-01', 10);
  await receive('soon', '2998-01-01', 3);
  assert.equal((await receive('soon', '2997-01-01', 3)).status, 409);
  assert.equal((await give(14)).status, 409);
  const both = await Promise.all([give(5), give(5)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409], 'the same line is not dispensed twice unseen');
  assert.deepEqual(both.find((r) => r.status === 201).body.batches, [{ batchNo: 'soon', quantity: 3 }, { batchNo: 'late', quantity: 2 }]);
  assert.equal((await give(2, { reason: 'lost' })).status, 201);
  await assert.rejects(pool.query('delete from stock_movement'), /cannot be changed/);
});
