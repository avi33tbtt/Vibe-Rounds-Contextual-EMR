const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { billSetup } = require('./bill-setup');

test('invoices, payments, refunds and the day close reconcile and nothing is deleted', { skip }, async (t) => {
  const { pool, admin, desk, patient, bill } = await billSetup(t);
  const id = await bill();
  assert.equal((await desk(`/billing/patients/${patient}/invoices`, {})).status, 409);
  const pay = (amount, method = 'cash') => desk(`/billing/invoices/${id}/payments`, { amount, method });
  assert.equal((await pay('500')).status, 409);
  assert.equal((await pay('1.005')).status, 400);
  const both = await Promise.all([pay('300'), pay('300')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await pay('150.50', 'card')).status, 201);
  assert.equal((await desk(`/billing/invoices/${id}/refunds`, { amount: '50', method: 'cash', reason: 'x' })).status, 403);
  assert.equal((await admin(`/billing/invoices/${id}/refunds`, { amount: '50', method: 'cash' })).status, 400);
  assert.equal((await admin(`/billing/invoices/${id}/refunds`, { amount: '50', method: 'cash', reason: 'overcharged' })).status, 201);
  assert.equal((await admin(`/billing/invoices/${id}/cancel`, { reason: 'x' })).status, 409);
  const [invoice] = (await desk(`/billing/patients/${patient}/invoices`)).body.invoices;
  assert.deepEqual([invoice.total, invoice.paid, invoice.due], ['450.50', '400.50', '50.00']);
  assert.equal((await desk('/billing/day/close', { countedCash: '240' })).status, 409);
  const closed = (await desk('/billing/day/close', { countedCash: '250' })).body;
  assert.deepEqual(closed.expected, [{ method: 'card', amount: '150.50' }, { method: 'cash', amount: '250.00' }]);
  assert.equal(Number(closed.difference), 0);
  assert.deepEqual((await desk('/billing/day')).body.open, []);
  for (const table of ['payment', 'invoice', 'day_close']) await assert.rejects(pool.query(`delete from ${table}`), /cannot be changed/);
});
