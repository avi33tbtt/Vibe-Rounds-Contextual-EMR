const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { orderSetup, HBA1C } = require('./order-setup');

test('an order is charged once, also when asked twice at the same moment', { skip }, async (t) => {
  const { pool, doctor, signIn, patient, base, order } = await orderSetup(t);
  const admin = await signIn('admin');
  const desk = await signIn('frontdesk');
  const id = await order();
  await order({ text: 'Unlisted test' });
  assert.equal((await desk('/billing/prices', { name: 'HbA1c', price: '10' })).status, 403);
  assert.equal((await admin('/billing/prices', { name: 'HbA1c', price: '-1' })).status, 400);
  assert.equal((await admin('/billing/prices', { name: 'HbA1c', price: '450.50', ...HBA1C })).status, 201);
  const path = `/billing/patients/${patient}`;
  const make = () => desk(`${path}/charges`, {});
  const both = await Promise.all([make(), make()]);
  assert.equal(both[0].body.added + both[1].body.added, 1);
  assert.equal((await make()).body.added, 0);
  let account = (await desk(path)).body;
  assert.deepEqual([account.total, account.unpriced.map((o) => o.display)], ['450.50', ['Unlisted test']]);
  assert.equal((await doctor(path)).status, 403);
  await doctor(`${base}/orders/${id}/cancel`, { reason: 'not needed' });
  account = (await make()).body;
  assert.deepEqual([account.total, account.charges.length, account.charges[0].voidReason], ['0', 1, 'order cancelled']);
  await assert.rejects(pool.query('delete from charge'), /cannot be removed/);
});
