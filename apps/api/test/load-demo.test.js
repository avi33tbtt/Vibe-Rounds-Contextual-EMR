const test = require('node:test');
const assert = require('node:assert/strict');
const { testDb, skip } = require('./test-db');
const { loadDemo } = require('../src/load-demo');
const { searchConcepts } = require('../src/concepts');
const demo = require('../data/demo-concepts.json');

test('demo set loads, is marked and can be reloaded', { skip }, async (t) => {
  const pool = await testDb(t);
  await loadDemo(pool);
  await loadDemo(pool);
  const { rows } = await pool.query('select count(*)::int as n from concept');
  assert.equal(rows[0].n, demo.concepts.length);
  const [hit] = await searchConcepts(pool, { q: 'htn' });
  assert.equal(hit.code, '38341003');
  assert.equal(hit.sourceKind, 'demo');
});

test('a failed load changes nothing', { skip }, async (t) => {
  const pool = await testDb(t);
  await loadDemo(pool);
  const bad = { ...demo, concepts: [demo.concepts[0], { system: 'urn:test', code: 'x' }] };
  await assert.rejects(loadDemo(pool, bad));
  const { rows } = await pool.query('select count(*)::int as n from concept');
  assert.equal(rows[0].n, demo.concepts.length);
});
