const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { orderSetup } = require('./order-setup');

test('specimen steps follow the order of states and each is logged', { skip }, async (t) => {
  const { pool, doctor, nurse, signIn, base, order } = await orderSetup(t);
  const id = await order();
  const listed = async () => (await nurse('/lab/worklist')).body.orders.find((o) => o.id === id);
  assert.equal((await listed()).status, 'ordered');
  assert.equal((await nurse(`/lab/${id}/receive`, {})).status, 409);
  assert.equal((await nurse(`/lab/${id}/collect`, {})).status, 400);
  assert.equal((await nurse(`/lab/${id}/collect`, { detail: 'blood' })).status, 200);
  assert.equal((await nurse(`/lab/${id}/reject`, { detail: 'clotted' })).status, 200);
  await nurse(`/lab/${id}/collect`, { detail: 'blood' });
  await nurse(`/lab/${id}/receive`, {});
  const [saved] = (await doctor(`${base}/orders`)).body.orders;
  assert.deepEqual(saved.history.map((h) => h.status), ['ordered', 'collected', 'ordered', 'collected', 'received']);
  assert.equal(saved.history[2].detail, 'clotted');
  const logged = await pool.query("select count(*)::int as n from audit_log where action like 'order.%' and action <> 'order.list'");
  assert.equal(logged.rows[0].n, 5);
  await assert.rejects(pool.query('delete from order_event'), /cannot be changed/);
  assert.equal((await (await signIn('frontdesk'))('/lab/worklist')).status, 403);
});
