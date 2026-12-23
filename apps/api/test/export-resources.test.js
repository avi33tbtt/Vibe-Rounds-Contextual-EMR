const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { seeded } = require('./export-data');
const { TABLES, readResources, toNdjson, toBundle } = require('../src/export/resources');

test('every listed resource type exports, without entries made in error', { skip }, async (t) => {
  const { pool, wrong } = await seeded(t);
  const resources = await readResources(pool);
  assert.deepEqual([...new Set(resources.map((r) => r.resourceType))], Object.values(TABLES));
  assert.ok(!resources.some((r) => r.id === wrong.id));
  assert.deepEqual(toNdjson(resources).trim().split('\n').map((l) => JSON.parse(l)), resources);
  assert.deepEqual(toBundle(resources).entry.map((e) => e.resource), resources);
  assert.deepEqual(await readResources(pool, ['nobody']), []);
});
