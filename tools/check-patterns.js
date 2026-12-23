// Imports an export into a running Patterns app as a new batch and compares its tables with the EMR's counts.
// usage: APP_DATABASE_URL=... APP_USERNAME=... APP_PASSWORD=... node tools/check-patterns.js <file.ndjson> <app url> <new batch>
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { Client } = require('pg');

async function main(file, url, batch) {
  const bundle = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const expected = JSON.parse(fs.readFileSync(`${file}.expected.json`, 'utf8'));
  const headers = { 'Content-Type': 'application/json' };
  const login = await fetch(`${url}/api/sign-in`, {
    method: 'POST', headers, body: JSON.stringify({ username: process.env.APP_USERNAME, password: process.env.APP_PASSWORD })
  });
  assert.equal(login.status, 200, 'sign-in failed');
  headers.cookie = login.headers.get('set-cookie').split(';')[0];
  const res = await fetch(`${url}/api/batches`, { method: 'POST', headers, body: JSON.stringify({ dataKind: 'synthetic', batchName: batch, bundle }) });
  const sent = await res.json();
  assert.equal(res.status, 202, sent.error);
  assert.deepEqual(sent.skipped, {});
  let job;
  for (let i = 0; i < 100 && !['done', 'failed', 'cancelled'].includes(job?.state); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    job = await (await fetch(`${url}/api/jobs/${sent.job}`, { headers })).json();
  }
  assert.equal(job.state, 'done', job.error);
  assert.deepEqual(job.result.problems, []);

  const db = new Client({ connectionString: process.env.APP_DATABASE_URL });
  await db.connect();
  try {
    const counts = {};
    for (const table of Object.keys(expected.counts)) {
      counts[table] = (await db.query(`select count(*)::int as n from fhir_${table}_${batch}`)).rows[0].n;
    }
    const { rows } = await db.query(`select code, count(*)::int as n from fhir_observation_${batch} where code is not null group by code`);
    assert.deepEqual(counts, expected.counts);
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.code, r.n])), expected.codes);
    console.log('batch accepted, counts match', JSON.stringify(counts));
  } finally {
    await db.end();
  }
}

main(...process.argv.slice(2)).catch((err) => { console.error(err.message); process.exit(1); });
