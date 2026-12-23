const fs = require('node:fs/promises');
const path = require('node:path');
const { createPool } = require('./db');

const DIR = path.join(__dirname, '../../../db/migrations');

// applies new db/migrations/*.sql files in name order, all or nothing
async function migrate(pool, dir = DIR) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select pg_advisory_xact_lock(hashtext('emr-migrate'))");
    await client.query('create table if not exists schema_migration (name text primary key, applied_at timestamptz not null default now())');
    const done = new Set((await client.query('select name from schema_migration')).rows.map((r) => r.name));
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.sql') && !done.has(f)).sort();
    for (const file of files) {
      await client.query(await fs.readFile(path.join(dir, file), 'utf8'));
      await client.query('insert into schema_migration (name) values ($1)', [file]);
    }
    await client.query('commit');
    return files;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { migrate };

if (require.main === module) {
  const pool = createPool();
  if (!pool) throw new Error('Set DATABASE_URL');
  migrate(pool)
    .then((files) => console.log(files.length ? `applied: ${files.join(', ')}` : 'database is up to date'))
    .catch((err) => { console.error(err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
