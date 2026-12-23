// Loads one file as one source, in one transaction: all or nothing.
const path = require('node:path');
const { bad, resolveInside, readLines, sha256 } = require('./files');
const { TYPES } = require('./formats');

const BATCH = 5000;

async function readRows(client, file, parse) {
  let names = [];
  let links = [];
  let lineNo = 0;
  let skipped = 0;
  const flushNames = async () => {
    await client.query('insert into stage_name select * from unnest($1::text[], $2::text[], $3::int[], $4::boolean[])', [
      names.map((r) => r.code), names.map((r) => r.display), names.map((r) => r.rank), names.map((r) => r.active !== false)
    ]);
    names = [];
  };
  const flushLinks = async () => {
    await client.query('insert into stage_link select * from unnest($1::text[], $2::text[])', [
      links.map((r) => r.child), links.map((r) => r.parent)
    ]);
    links = [];
  };
  for await (const line of readLines(file)) {
    lineNo += 1;
    if (!line.trim()) continue;
    let row;
    try {
      row = parse(line);
      if (row && (row.child !== undefined ? !row.child || !row.parent : !row.code || !row.display)) throw bad('a code or name is empty');
    } catch (err) {
      throw bad(`Line ${lineNo}: ${err.message}. Nothing was changed.`);
    }
    if (!row || (row.child !== undefined && row.child === row.parent)) { skipped += 1; continue; }
    if (row.child !== undefined) links.push(row);
    else {
      names.push(row);
      if (row.parent) links.push({ child: row.code, parent: row.parent });
    }
    if (names.length >= BATCH) await flushNames();
    if (links.length >= BATCH) await flushLinks();
  }
  await flushNames();
  await flushLinks();
  return skipped;
}

// ICD-10 files have no link file: E11.65 sits under E11.6 or E11, whichever is loaded
const DERIVE = `
  insert into concept_link (source_id, system, child_code, parent_code)
  select $1, $2, c.code, p.code
  from concept c
  cross join lateral (
    select x.code from concept x
    where x.source_id = $1 and length(x.code) < length(c.code) and starts_with(c.code, x.code)
    order by length(x.code) desc limit 1
  ) p
  where c.source_id = $1
  on conflict do nothing`;

async function loadFile(pool, { file, type, system, release, licence, replace = false }, env = process.env) {
  if (!Object.hasOwn(TYPES, type)) throw bad('Choose the type of file.');
  const def = TYPES[type];
  const uri = def.system || String(system || '').trim();
  if (!/^(https?:\/\/|urn:)\S{1,200}$/.test(uri)) throw bad('A CSV file needs a code system URI (http, https or urn).');
  const real = resolveInside(file, env);
  const digest = await sha256(real);
  const name = `${type} ${uri}`;
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select pg_advisory_xact_lock(hashtext('emr-terminology'))");
    const old = await client.query('select id from concept_source where name = $1', [name]);
    if (old.rows.length && !replace) throw bad('This type and system is already loaded. Choose replace.', 409);
    await client.query('delete from concept_source where name = $1', [name]);
    await client.query('create temporary table stage_name (code text, display text, rank int, active boolean) on commit drop');
    await client.query('create temporary table stage_link (child text, parent text) on commit drop');
    const skipped = await readRows(client, real, def.parser());
    const source = (await client.query(
      `insert into concept_source (name, kind, licence, loader, release, file_name, sha256, skipped_count)
       values ($1, 'file', $2, $3, $4, $5, $6, $7) returning id`,
      [name, licence || null, type, release || null, path.basename(real), digest, skipped]
    )).rows[0].id;
    // best ranked name is the display, the other names are synonyms
    await client.query(
      `insert into concept (source_id, system, code, display, active)
       select distinct on (code) $1, $2, code, display, active from stage_name order by code, rank, display`,
      [source, uri]
    );
    await client.query(
      `insert into concept_synonym (concept_id, term)
       select distinct c.id, s.display from stage_name s
       join concept c on c.source_id = $1 and c.code = s.code
       where s.display <> c.display`,
      [source]
    );
    await client.query(
      'insert into concept_link (source_id, system, child_code, parent_code) select distinct $1::int, $2, child, parent from stage_link',
      [source, uri]
    );
    if (def.deriveParents) await client.query(DERIVE, [source, uri]);
    const counts = (await client.query(
      `update concept_source set
         concept_count = (select count(*) from concept where source_id = $1),
         link_count = (select count(*) from concept_link where source_id = $1)
       where id = $1 returning id, concept_count as concepts, link_count as links, skipped_count as skipped`,
      [source]
    )).rows[0];
    if (!counts.concepts && !counts.links) throw bad('No usable rows in this file. Nothing was changed.');
    await client.query('commit');
    return counts;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { loadFile };

if (require.main === module) {
  const { createPool } = require('../db');
  const { migrate } = require('../migrate');
  const { parseArgs } = require('node:util');
  const options = Object.fromEntries(['file', 'type', 'system', 'release', 'licence'].map((k) => [k, { type: 'string' }]));
  const { values } = parseArgs({ options: { ...options, replace: { type: 'boolean' } } });
  const pool = createPool();
  if (!pool) throw new Error('Set DATABASE_URL');
  migrate(pool)
    .then(() => loadFile(pool, values))
    .then((c) => console.log(`loaded ${c.concepts} concepts, ${c.links} links, ${c.skipped} rows skipped`))
    .catch((err) => { console.error(err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
