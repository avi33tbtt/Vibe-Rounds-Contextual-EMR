const test = require('node:test');
const assert = require('node:assert/strict');
const { testDb, skip } = require('./test-db');
const { searchConcepts } = require('../src/concepts');

test('search by name, synonym and code', { skip }, async (t) => {
  const pool = await testDb(t);
  const source = (await pool.query("insert into concept_source (name, kind, loader) values ('t', 'demo', 'test') returning id")).rows[0].id;
  const add = async (code, display, active = true, terms = []) => {
    const { rows } = await pool.query(
      "insert into concept (source_id, system, code, display, active) values ($1, 'urn:test', $2, $3, $4) returning id",
      [source, code, display, active]
    );
    for (const term of terms) await pool.query('insert into concept_synonym values ($1, $2)', [rows[0].id, term]);
  };
  await add('A1', 'Alpha disorder', true, ['first letter', 'alpha']);
  await add('B2', 'Pre-alpha state');
  await add('C3', 'Alpha retired', false);
  const codes = async (query) => (await searchConcepts(pool, query)).map((c) => c.code);

  assert.deepEqual(await codes({ q: 'DISORDER' }), ['A1']);
  assert.deepEqual(await codes({ q: 'first let' }), ['A1']);
  assert.deepEqual(await codes({ q: 'b2' }), ['B2']);
  // exact synonym ranks before "contains"; retired concepts are hidden
  assert.deepEqual(await codes({ q: 'alpha' }), ['A1', 'B2']);
  assert.deepEqual(await codes({ q: 'alpha', limit: 1 }), ['A1']);
  assert.deepEqual(await codes({ q: 'alpha', system: 'urn:other' }), []);
  // wildcards are plain text; empty search returns nothing
  assert.deepEqual(await codes({ q: '%' }), []);
  assert.deepEqual(await codes({ q: '  ' }), []);
});
