const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { orderSetup, HBA1C } = require('./order-setup');

test('a doctor orders from the visit with codes from the concept service', { skip }, async (t) => {
  const { doctor, nurse, signIn, base, visitId, order } = await orderSetup(t);
  const offered = (await doctor(`${base}/orders/catalogue?category=lab`)).body.tests;
  assert.ok(offered.some((c) => c.code === HBA1C.code && c.sourceKind === 'demo'));
  assert.equal((await doctor(`${base}/orders/catalogue?category=lab&q=hemoglobin`)).body.tests[0].code, HBA1C.code);
  assert.equal((await nurse(`${base}/orders`, { visitId, category: 'lab', concept: HBA1C })).status, 403);
  assert.equal((await doctor(`${base}/orders`, { visitId, category: 'imaging', concept: HBA1C })).status, 400);
  assert.equal((await doctor(`${base}/orders`, { visitId: 'nope', category: 'lab', concept: HBA1C })).status, 404);
  const id = await order();
  assert.equal((await doctor(`${base}/orders/${id}/cancel`, {})).status, 400);
  assert.equal((await doctor(`${base}/orders/${id}/cancel`, { reason: 'not needed' })).status, 200);
  const [saved] = (await nurse(`${base}/orders`)).body.orders;
  assert.deepEqual(saved.history.map((h) => h.status), ['ordered', 'cancelled']);
  assert.equal((await (await signIn('frontdesk'))(`${base}/orders`)).status, 403);
});
