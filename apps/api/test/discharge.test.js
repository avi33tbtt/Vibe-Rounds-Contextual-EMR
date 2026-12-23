const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { wardSetup } = require('./ward-setup');

test('open orders are listed and must have been seen before discharge', { skip }, async (t) => {
  const { pool, doctor, nurse, patient, beds, admit, order } = await wardSetup(t);
  const id = await admit();
  const item = { concept: { text: 'Synthetic medicine' }, dose: 1, unit: 'tablet', route: 'oral', frequency: 'once a day', days: 3 };
  await doctor(`/inpatient/${id}/medicines`, { item });
  const test1 = await order();
  const listed = (await doctor(`/inpatient/${id}/discharge`)).body;
  assert.deepEqual(listed.open.orders.map((o) => o.id), [test1]);
  const body = {
    summary: { diagnosis: 'd', course: 'c', treatment: 't', followUp: 'f' },
    checklist: { medicines: true, followUp: true, documents: true }, seenOrders: [], seenCriticals: []
  };
  const path = `/inpatient/${id}/discharge`;
  assert.equal((await nurse(path, body)).status, 403);
  assert.equal((await doctor(path, { ...body, checklist: {} })).status, 400);
  assert.equal((await doctor(path, body)).status, 409, 'the open order was not seen');
  assert.equal((await doctor(path, { ...body, seenOrders: [test1] })).status, 200);
  assert.equal((await doctor(path, { ...body, seenOrders: [test1] })).status, 409);
  const paper = (await nurse(`/inpatient/${id}/summary`)).body;
  assert.equal(paper.summary.openAtDischarge.orders.length, 1);
  assert.equal((await pool.query('select count(*)::int as n from med_order where stopped_at is null')).rows[0].n, 0);
  assert.equal((await doctor('/inpatient', { patientId: patient, bedId: beds[0], reason: 'back again' })).status, 201, 'the bed is free');
  assert.equal((await nurse(`/inpatient/discharged/${patient}`)).body.stays.length, 1);
  await assert.rejects(pool.query('update admission set summary = null where id = $1', [id]), /cannot be changed/);
});
