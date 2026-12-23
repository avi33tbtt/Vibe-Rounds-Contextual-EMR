const test = require('node:test');
const assert = require('node:assert/strict');
const { testDb, skip } = require('./test-db');
const { seedDemo } = require('../src/seed-demo');

test('demo data loads once into an empty database', { skip }, async (t) => {
  const pool = await testDb(t);
  await assert.rejects(seedDemo(pool, 'short'), /EMR_PASSWORD/);
  assert.equal((await seedDemo(pool, 'made-up-pass')).patients.length, 3);
  const count = async (table) => Number((await pool.query(`select count(*) from ${table}`)).rows[0].count);
  assert.equal(await count('diagnosis'), 3);
  assert.equal(await count('patient_entry'), 3);
  assert.ok(await count('observation') > 30);
  await assert.rejects(seedDemo(pool, 'made-up-pass'), /already here/);
});
