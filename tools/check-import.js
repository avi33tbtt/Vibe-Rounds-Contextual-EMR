// Imports an export into a running Cohort or Case app and compares its tables with the EMR's counts.
// usage: APP_DATABASE_URL=... IMPORT_PASSWORD=... node tools/check-import.js <file.ndjson> <app url> <new batch> [timeline]
// "timeline" also compares one patient's timeline (Case app).
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { Client } = require('pg');

async function checkTimeline(url, batch, expected) {
  const res = await fetch(`${url}/api/explorer/patient?id=${expected.patient}&batchId=${batch}`);
  assert.equal(res.status, 200);
  const got = await res.json();
  const values = new Map(got.labs.map((l) => [`${l.code}|${l.date}`, l.value]));
  const events = got.timeline.map((e) => [e.type, e.date, e.code, e.type === 'lab' ? values.get(`${e.code}|${e.date}`) ?? null : null]);
  const order = (list) => list.map((e) => JSON.stringify(e)).sort();
  assert.deepEqual(order(events), order(expected.events));
  assert.equal(got.counts.allergies, expected.allergies);
  console.log(`timeline matches: ${events.length} dated events, ${expected.allergies} undated allergy`);
}

async function main(file, url, batch, timeline) {
  const bundle = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const expected = JSON.parse(fs.readFileSync(`${file}.expected.json`, 'utf8'));
  const res = await fetch(`${url}/api/import-fhir`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-import-password': process.env.IMPORT_PASSWORD },
    body: JSON.stringify({ batchId: batch, bundle, attested: true })
  });
  assert.equal(res.status, 200, await res.text());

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
    console.log('counts match', JSON.stringify({ counts, codes: expected.codes }));
    if (timeline) await checkTimeline(url, batch, expected.timeline);
  } finally {
    await db.end();
  }
}

main(...process.argv.slice(2)).catch((err) => { console.error(err.message); process.exit(1); });
