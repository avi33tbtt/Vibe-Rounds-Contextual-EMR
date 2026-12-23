const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { orderSetup } = require('./order-setup');

test('an imaging report attaches to its order and is a draft until verified', { skip }, async (t) => {
  const { pool, doctor, nurse, base, order } = await orderSetup(t);
  const id = await order({ system: 'http://snomed.info/sct', code: '399208008' }, 'imaging');
  const add = async (owner) => (await pool.query(
    "insert into attachment (patient_id, name, media_type, content, uploaded_by) values ($1, 'film.pdf', 'application/pdf', 'x', (select min(id) from app_user)) returning id",
    [owner])).rows[0].id;
  const other = (await doctor('/patients', { name: 'Synthetic Other', gender: 'male', age: 20 })).body.patient.id;
  const patient = base.split('/').at(-1);
  assert.equal((await nurse(`${base}/orders/${id}/report`, { report: 'x' })).status, 403);
  assert.equal((await doctor(`${base}/orders/${id}/report`, { report: 'x', attachmentId: await add(other) })).status, 404);
  assert.equal((await doctor(`/patients/${other}/orders/${id}/report`, { report: 'x' })).status, 404);
  const file = await add(patient);
  assert.equal((await doctor(`${base}/orders/${id}/report`, { report: 'Draft', attachmentId: file })).status, 201);
  await doctor(`${base}/orders/${id}/report`, { report: 'Clear lungs', attachmentId: file });
  assert.equal((await doctor(`${base}/orders/${id}/verify-report`, {})).status, 200);
  assert.equal((await doctor(`${base}/orders/${id}/report`, { report: 'change' })).status, 409);
  const [saved] = (await doctor(`${base}/orders`)).body.orders;
  assert.deepEqual([saved.status, saved.report.text, saved.report.fileName, saved.report.final], ['verified', 'Clear lungs', 'film.pdf', true]);
});
