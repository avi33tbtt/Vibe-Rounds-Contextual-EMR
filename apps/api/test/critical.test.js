const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { orderSetup } = require('./order-setup');

test('a critical result stays open until a named clinician acknowledges it', { skip }, async (t) => {
  const { pool, doctor, nurse, order } = await orderSetup(t);
  const id = await order({ system: 'http://loinc.org', code: '2339-0' });
  await nurse(`/lab/${id}/collect`, { detail: 'blood' });
  await nurse(`/lab/${id}/receive`, {});
  await nurse(`/lab/${id}/result`, { value: '32', unit: 'mg/dL' });
  const open = async () => (await nurse('/critical')).body.alerts;
  const [alert] = await open();
  assert.deepEqual([alert.flag, alert.state], ['critical-low', 'unverified']);
  await doctor(`/lab/${id}/send-back`, { detail: 'repeat it' });
  assert.equal((await open())[0].state, 'sent back', 'sending the result back does not close it');
  assert.equal((await nurse(`/critical/${alert.id}/acknowledge`, { action: 'seen' })).status, 403);
  assert.equal((await doctor(`/critical/${alert.id}/acknowledge`, {})).status, 400);
  assert.equal((await doctor(`/critical/${alert.id}/acknowledge`, { action: 'glucose given' })).body.by, 'test-doctor');
  assert.equal((await open()).length, 0);
  assert.equal((await doctor(`/critical/${alert.id}/acknowledge`, { action: 'again' })).status, 404);
  await assert.rejects(pool.query('delete from critical_alert'), /cannot be changed/);
});
