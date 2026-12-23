const { createPool } = require('./db');
const { migrate } = require('./migrate');
const demo = require('../data/demo-concepts.json');

// replaces the demo source in one transaction
async function loadDemo(pool, set = demo) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select pg_advisory_xact_lock(hashtext('emr-load-demo'))");
    await client.query("delete from concept_source where name = $1 and kind = 'demo'", [set.name]);
    const { rows } = await client.query(
      "insert into concept_source (name, kind, licence, loader) values ($1, 'demo', $2, 'load-demo') returning id",
      [set.name, set.licence]
    );
    for (const c of set.concepts) {
      const added = await client.query(
        'insert into concept (source_id, system, code, display, category, unit) values ($1, $2, $3, $4, $5, $6) returning id',
        [rows[0].id, c.system, c.code, c.display, c.category, c.unit || null]
      );
      for (const term of new Set(c.synonyms || [])) {
        await client.query('insert into concept_synonym (concept_id, term) values ($1, $2)', [added.rows[0].id, term]);
      }
    }
    await client.query('commit');
    return set.concepts.length;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { loadDemo };

if (require.main === module) {
  const pool = createPool();
  if (!pool) throw new Error('Set DATABASE_URL');
  migrate(pool)
    .then(() => loadDemo(pool))
    .then((count) => console.log(`loaded ${count} demo concepts`))
    .catch((err) => { console.error(err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
