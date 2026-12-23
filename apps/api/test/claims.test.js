const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { billSetup } = require('./bill-setup');

test('a claim is written from an invoice under a valid policy of the same patient', { skip }, async (t) => {
  const { admin, desk, doctor, patient, base, visitId, bill } = await billSetup(t);
  await doctor(`${base}/records/diagnosis`, { concept: { text: 'Synthetic diagnosis' }, encounterId: visitId });
  const invoice = await bill();
  assert.equal((await desk('/billing/insurers', { name: 'Demo Insurer' })).status, 403);
  const insurerId = (await admin('/billing/insurers', { name: 'Demo Insurer' })).body.id;
  const policy = async (validFrom, validTo, owner = patient) =>
    (await desk(`/billing/patients/${owner}/policies`, { insurerId, memberNumber: 'M1', validFrom, validTo })).body.id;
  const make = (policyId) => desk(`/billing/invoices/${invoice}/claims`, { policyId });
  assert.equal((await make(await policy('2000-01-01', '2000-12-31'))).status, 409);
  const other = (await doctor('/patients', { name: 'Synthetic Else', gender: 'male', age: 20 })).body.patient.id;
  assert.equal((await make(await policy('2000-01-01', '2999-12-31', other))).status, 404);
  const good = await policy('2000-01-01', '2999-12-31');
  const made = await make(good);
  assert.equal(made.status, 201);
  assert.equal((await make(good)).status, 409);
  const out = (await desk(`/billing/claims/${made.body.id}/export`)).body;
  assert.deepEqual([out.format, out.invoice.total, out.memberNumber, out.diagnoses[0].text], ['emr-claim/1', '450.50', 'M1', 'Synthetic diagnosis']);
  await desk(`/billing/claims/${made.body.id}/cancel`, {});
  assert.equal((await desk(`/billing/claims/${made.body.id}/export`)).status, 404);
  assert.equal((await make(good)).status, 201);
});
