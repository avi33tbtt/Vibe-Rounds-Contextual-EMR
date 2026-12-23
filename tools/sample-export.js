// Builds synthetic patients on a throwaway schema, exports them through the API and notes what the EMR holds.
// Then corrects one value, marks one record entered in error, adds one, and exports again to <out>.edited.
// usage: TEST_DATABASE_URL=... node tools/sample-export.js <out.ndjson>
const fs = require('node:fs');
const path = require('node:path');
const { testApp } = require('../apps/api/test/test-app');
const { loadDemo } = require('../apps/api/src/load-demo');
const { loadContext, pseudonym } = require('../apps/api/src/export/deidentify');
const { TABLES, readResources } = require('../apps/api/src/export/resources');

// one patient's events as the EMR holds them: type, day, code, value
const EVENT = {
  Condition: ['condition', (r) => r.onsetDateTime || r.recordedDate], MedicationStatement: ['medication', (r) => r.effectiveDateTime],
  Observation: ['lab', (r) => r.effectiveDateTime], Procedure: ['procedure', (r) => r.performedDateTime],
  Encounter: ['encounter', (r) => r.period.start], Immunization: ['immunization', (r) => r.occurrenceDateTime]
};
const event = (r) => {
  const [type, when] = EVENT[r.resourceType];
  const code = r.class?.code || (r.code || r.vaccineCode || r.medicationCodeableConcept)?.coding?.[0]?.code;
  return [type, when(r).slice(0, 10), code || null, r.valueQuantity?.value ?? null];
};

async function main(out) {
  const done = [];
  const { pool, signIn } = await testApp({ after: (fn) => done.push(fn) });
  await loadDemo(pool);
  const admin = await signIn('admin');
  await admin('/forms', { text: fs.readFileSync(path.join(__dirname, '../packages/core/forms/dm2-monitoring.json'), 'utf8') });
  const doctor = await signIn('doctor');
  for (let n = 1; n <= 5; n += 1) {
    const { patient } = (await doctor('/patients', { name: `Sample ${n}`, birthDate: `19${60 + n}-03-04`, gender: 'female' })).body;
    const add = (kind, body) => doctor(`/patients/${patient.id}/records/${kind}`, body);
    await add('encounter', { start: '2026-01-05' });
    await add('diagnosis', { concept: { system: 'http://snomed.info/sct', code: '44054006' }, onset: '2020-01-01' });
    for (const [kind, text] of [['procedure', 'p'], ['immunization', 'v'], ['medication', 'm'], ['allergy', 'a']]) {
      await add(kind, { concept: { text } });
    }
    for (const day of ['2026-01-10', '2026-04-10']) {
      const saved = await doctor(`/patients/${patient.id}/responses`,
        { formId: 'dm2-monitoring', version: '0.1.0', effective: day, answers: { hba1c: '7.2', sbp: String(130 + n), dbp: String(80 + n) } });
      if (saved.status !== 201) throw new Error(saved.body.error);
    }
  }
  const exported = await doctor('/exports', { scope: 'all', format: 'bundle' });
  fs.writeFileSync(out, exported.body.entry.map((e) => `${JSON.stringify(e.resource)}\n`).join(''));
  const held = await readResources(pool);
  const counts = Object.fromEntries(Object.keys(TABLES).map((t) => [t, held.filter((r) => r.resourceType === TABLES[t]).length]));
  const codes = {};
  for (const r of held.filter((x) => x.resourceType === 'Observation')) {
    const code = r.code.coding?.[0]?.code;
    if (code) codes[code] = (codes[code] || 0) + 1;
  }
  const real = held.find((r) => r.resourceType === 'Patient').id;
  const theirs = await readResources(pool, [real]);
  const timeline = {
    patient: pseudonym((await loadContext(pool)).key, real),
    events: theirs.filter((r) => EVENT[r.resourceType]).map(event),
    allergies: theirs.filter((r) => r.resourceType === 'AllergyIntolerance').length
  };
  fs.writeFileSync(`${out}.expected.json`, JSON.stringify({ counts, codes, timeline }, null, 2));
  const at = `/patients/${real}/records/observation`;
  const rows = (await doctor(at)).body.records;
  const one = (code) => rows.find((r) => r.resource.code.coding?.[0]?.code === code).id;
  await doctor(`${at}/${one('4548-4')}/correct`, { value: '9.9', reason: 'sample edit' });
  await doctor(`${at}/${one('8462-4')}/entered-in-error`, { reason: 'sample edit' });
  await doctor(at, { concept: { system: 'http://loinc.org', code: '8480-6' }, value: '150', unit: 'mm[Hg]' });
  const again = await doctor('/exports', { scope: 'all', format: 'bundle' });
  fs.writeFileSync(`${out}.edited`, again.body.entry.map((e) => `${JSON.stringify(e.resource)}\n`).join(''));
  for (const fn of done.reverse()) await fn();
}

main(process.argv[2]).catch((err) => { console.error(err.message); process.exit(1); });
