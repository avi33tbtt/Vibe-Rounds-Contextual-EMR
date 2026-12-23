const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { wardSetup } = require('./ward-setup');

test('missed and held doses need a reason, and a dose is not recorded twice', { skip }, async (t) => {
  const { pool, doctor, nurse, admit } = await wardSetup(t);
  const id = await admit();
  const path = `/inpatient/${id}/medicines`;
  const item = { concept: { text: 'Synthetic medicine' }, dose: 1, unit: 'tablet', route: 'oral', frequency: 'twice a day', days: 3 };
  assert.equal((await nurse(path, { item })).status, 403);
  const order = (await doctor(path, { item })).body.id;
  const dose = (body) => nurse(`${path}/${order}/doses`, body);
  assert.equal((await dose({ outcome: 'held' })).status, 400);
  assert.equal((await dose({ outcome: 'missed', reason: '  ' })).status, 400);
  assert.equal((await dose({ outcome: 'held', reason: 'nil by mouth' })).status, 201);
  assert.equal((await dose({ outcome: 'given' })).status, 201);
  assert.equal((await dose({ outcome: 'given' })).status, 409);
  await assert.rejects(pool.query('delete from administration'), /cannot be changed/);
  assert.equal((await doctor(`${path}/${order}/stop`, { reason: 'done' })).status, 200);
  assert.equal((await dose({ outcome: 'given' })).status, 409);
  const [saved] = (await nurse(path)).body.orders;
  assert.deepEqual(saved.doses.map((d) => d.outcome), ['given', 'held']);
  const { rows } = await pool.query("select json_content ->> 'status' as status from medication");
  assert.equal(rows[0].status, 'stopped');
});
