const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { orderSetup } = require('./order-setup');

test('a result is final, and in the record, only once verified', { skip }, async (t) => {
  const { pool, doctor, nurse, base, order } = await orderSetup(t);
  const id = await order();
  await nurse(`/lab/${id}/collect`, { detail: 'blood' });
  await nurse(`/lab/${id}/receive`, {});
  const count = async () => (await pool.query("select count(*)::int as n from observation where code = '4548-4'")).rows[0].n;
  const shown = async () => (await doctor(`${base}/orders`)).body.orders[0];

  assert.equal((await nurse(`/lab/${id}/result`, { value: '7.2', unit: 'mmol/mol' })).status, 400, 'another unit is refused');
  assert.equal((await nurse(`/lab/${id}/result`, { value: 'high', unit: '%' })).status, 400);
  assert.equal((await nurse(`/lab/${id}/result`, { value: '72', unit: '%' })).body.final, false);
  assert.equal((await shown()).result.final, false);
  assert.equal(await count(), 0);
  assert.equal((await nurse(`/lab/${id}/verify`, {})).status, 403);
  assert.equal((await doctor(`/lab/${id}/send-back`, { detail: 'typing error' })).status, 200);
  assert.equal((await shown()).result, null);

  await nurse(`/lab/${id}/result`, { value: '7.2', unit: '%' });
  assert.equal((await doctor(`/lab/${id}/verify`, {})).status, 200);
  assert.equal((await doctor(`/lab/${id}/verify`, {})).status, 409);
  const saved = await shown();
  assert.deepEqual([saved.status, saved.result.final, saved.result.flag], ['verified', true, 'high']);
  assert.equal(await count(), 1);
  const { rows } = await pool.query("select json_content as r from observation where code = '4548-4'");
  assert.equal(rows[0].r.interpretation[0].coding[0].code, 'H');
  assert.equal(rows[0].r.encounter.reference, `Encounter/${saved.visitId}`);
});
