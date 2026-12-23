const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { wardSetup } = require('./ward-setup');

test('fluid totals match the entries that are not struck out', { skip }, async (t) => {
  const { nurse, admit } = await wardSetup(t);
  const id = await admit();
  const add = (direction, ml) => nurse(`/inpatient/${id}/fluids`, { direction, ml, kind: 'water' });
  assert.equal((await add('in', 0)).status, 400);
  for (const [direction, ml] of [['in', 200], ['in', 350], ['out', 100], ['in', 999]]) assert.equal((await add(direction, ml)).status, 201);
  let chart = (await nurse(`/inpatient/${id}/nursing`)).body;
  const wrong = chart.fluids.find((f) => f.ml === 999).id;
  assert.equal((await nurse(`/inpatient/${id}/fluids/${wrong}/strike`, {})).status, 400);
  await nurse(`/inpatient/${id}/fluids/${wrong}/strike`, { reason: 'typed wrong' });
  assert.equal((await nurse(`/inpatient/${id}/observations`, { vitals: {} })).status, 400);
  const first = chart.vitals[0];
  assert.equal((await nurse(`/inpatient/${id}/observations`, { vitals: { [first.key]: first.min } })).status, 201);
  chart = (await nurse(`/inpatient/${id}/nursing`)).body;
  const total = (key) => chart.totals.reduce((sum, day) => sum + day[key], 0);
  assert.deepEqual([total('in'), total('out'), total('balance')], [550, 100, 450]);
  assert.equal(chart.fluids.length, 4);
  assert.equal(chart.observations.length, 1);
});
