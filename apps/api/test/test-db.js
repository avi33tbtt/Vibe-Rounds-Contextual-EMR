// A throwaway schema per test file, so tests never touch existing tables.
const { Pool } = require('pg');
const { migrate } = require('../src/migrate');

const url = process.env.TEST_DATABASE_URL;

async function testDb(t) {
  const schema = `test_${process.pid}_${Date.now()}`;
  const admin = new Pool({ connectionString: url });
  await admin.query(`create schema ${schema}`);
  const pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
  t.after(async () => {
    await pool.end();
    await admin.query(`drop schema ${schema} cascade`);
    await admin.end();
  });
  await migrate(pool);
  return pool;
}

const skip = url ? false : 'TEST_DATABASE_URL not set';
// CI must not pass by skipping
if (process.env.CI && !url) throw new Error('TEST_DATABASE_URL is required in CI');

module.exports = { testDb, skip };
