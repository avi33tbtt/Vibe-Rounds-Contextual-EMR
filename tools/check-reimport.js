// Imports an export and then its edited copy under the same batch name, and prints what the app keeps.
// usage: APP_DATABASE_URL=... node tools/check-reimport.js <file.ndjson> <app url> <new batch>
// Cohort and Case need IMPORT_PASSWORD; Patterns needs APP_USERNAME and APP_PASSWORD.
const fs = require('node:fs');
const { Client } = require('pg');

const read = (file) => fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

async function main(file, url, batch) {
  const headers = { 'Content-Type': 'application/json' };
  const patterns = Boolean(process.env.APP_USERNAME);
  if (patterns) {
    const login = await fetch(`${url}/api/sign-in`, {
      method: 'POST', headers, body: JSON.stringify({ username: process.env.APP_USERNAME, password: process.env.APP_PASSWORD })
    });
    headers.cookie = login.headers.get('set-cookie').split(';')[0];
  } else headers['x-import-password'] = process.env.IMPORT_PASSWORD;

  const db = new Client({ connectionString: process.env.APP_DATABASE_URL });
  await db.connect();
  const state = async (name = batch) => (await db.query(
    `select count(*)::int as observations, count(*) filter (where value = 9.9)::int as corrected,
       count(*) filter (where code = '8462-4')::int as diastolic from fhir_observation_${name}`
  )).rows[0];
  const send = async (bundle, name = batch) => {
    const res = await fetch(`${url}${patterns ? '/api/batches' : '/api/import-fhir'}`, {
      method: 'POST', headers,
      body: JSON.stringify(patterns ? { dataKind: 'synthetic', batchName: name, bundle } : { batchId: name, bundle, attested: true })
    });
    const body = await res.json();
    // Patterns imports in a background job
    for (let i = 0; body.job && i < 100; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      if ((await (await fetch(`${url}/api/jobs/${body.job}`, { headers })).json()).state === 'done') break;
    }
    return `${res.status}${body.error ? ` ${body.error}` : ''}`;
  };
  try {
    console.log('first import', await send(read(file)), JSON.stringify(await state()));
    console.log('edited import', await send(read(`${file}.edited`)), JSON.stringify(await state()));
    const fresh = `${batch}_new`;
    console.log('edited, new batch', await send(read(`${file}.edited`), fresh), JSON.stringify(await state(fresh)));
  } finally {
    await db.end();
  }
}

main(...process.argv.slice(2)).catch((err) => { console.error(err.message); process.exit(1); });
