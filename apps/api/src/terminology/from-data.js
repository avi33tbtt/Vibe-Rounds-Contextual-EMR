// Codes and names found in imported data, kept as one "data" source. A code is never made up from a name.
const { bad, resolveInside, readLines } = require('./files');

const FIELDS = ['code', 'medicationCodeableConcept', 'vaccineCode'];

function codingsIn(resource) {
  const out = [];
  for (const field of FIELDS) {
    const concept = resource?.[field];
    for (const c of concept?.coding || []) {
      const display = c.display || concept.text;
      if ([c.system, c.code, display].every((v) => typeof v === 'string' && v.trim())) {
        out.push({ system: c.system.trim(), code: c.code.trim(), display: display.trim() });
      }
    }
  }
  return out;
}

// adds what is new and leaves existing entries as they are
async function addDataConcepts(client, concepts) {
  const source = (await client.query(
    `insert into concept_source (name, kind, loader) values ('imported data', 'data', 'from-data')
     on conflict (name) do update set loaded_at = now() returning id`
  )).rows[0].id;
  const { rowCount } = await client.query(
    `insert into concept (source_id, system, code, display)
     select distinct on (s, c) $1::int, s, c, d from unnest($2::text[], $3::text[], $4::text[]) t(s, c, d) order by s, c, d
     on conflict (source_id, system, code) do nothing`,
    [source, concepts.map((c) => c.system), concepts.map((c) => c.code), concepts.map((c) => c.display)]
  );
  return rowCount;
}

async function loadFromBundle(pool, file, env = process.env) {
  const real = resolveInside(file, env);
  const lines = [];
  let size = 0;
  for await (const line of readLines(real)) {
    size += line.length;
    if (size > 50e6) throw bad('A bundle is limited to 50 MB. Split the file.', 413);
    lines.push(line);
  }
  let bundle;
  try { bundle = JSON.parse(lines.join('\n')); } catch { throw bad('This is not valid JSON. Nothing was changed.'); }
  if (bundle?.resourceType !== 'Bundle') throw bad('This is not a FHIR Bundle. Nothing was changed.');
  const found = (bundle.entry || []).flatMap((e) => codingsIn(e?.resource));
  if (!found.length) throw bad('No coded entries with a name in this bundle. Nothing was changed.');
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select pg_advisory_xact_lock(hashtext('emr-terminology'))");
    const concepts = await addDataConcepts(client, found);
    await client.query('commit');
    return { concepts, links: 0, skipped: 0 };
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { codingsIn, addDataConcepts, loadFromBundle };
