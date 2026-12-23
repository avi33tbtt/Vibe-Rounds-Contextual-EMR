const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

const RXNORM = 'http://www.nlm.nih.gov/research/umls/rxnorm';
const PENICILLIN = { system: 'http://snomed.info/sct', code: '764146007' };
const item = (concept) => ({ concept: concept.length ? { system: RXNORM, code: concept } : concept, dose: 1, unit: 'tablet', route: 'oral', frequency: 'once a day', days: 7 });
const [AMOXICILLIN, WARFARIN, ASPIRIN, METFORMIN] = ['308191', '855332', '243670', '861007'];

test('demo cases warn, and an override needs a reason', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  await loadDemo(pool);
  const doctor = await signIn('doctor');
  const patient = (await doctor('/patients', { name: 'Synthetic Safety', gender: 'male', age: 70 })).body.patient.id;
  const base = `/patients/${patient}`;
  const rx = `${base}/prescriptions`;
  const keys = async (...codes) => (await doctor(`${rx}/check`, { items: codes.map(item) })).body.warnings.map((w) => w.key).sort();

  await doctor(`${base}/records/allergy`, { concept: PENICILLIN });
  assert.deepEqual(await keys(AMOXICILLIN), ['allergy:amoxicillin:Penicillin']);
  assert.deepEqual(await keys(WARFARIN, ASPIRIN), ['interaction:aspirin+warfarin']);
  assert.deepEqual(await keys(METFORMIN, METFORMIN), ['duplicate:metformin']);
  assert.deepEqual(await keys(METFORMIN), []);
  // a typed name is checked too; an unknown one is named as not checked
  const typed = (await doctor(`${rx}/check`, { items: [item({ text: 'Amoxil syrup' }), item({ text: 'Local tonic' })] })).body;
  assert.equal(typed.warnings.length, 1);
  assert.deepEqual(typed.unchecked, ['Local tonic']);
  assert.equal(typed.source.demo, true);

  const refused = await doctor(rx, { items: [item(AMOXICILLIN)] });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.checks.warnings.length, 1);
  assert.equal((await doctor(rx, { items: [item(AMOXICILLIN)], overrides: { 'allergy:amoxicillin:Penicillin': '  ' } })).status, 409);
  assert.equal(Number((await pool.query('select count(*) from medication')).rows[0].count), 0);
  const made = await doctor(rx, { items: [item(AMOXICILLIN)], overrides: { 'allergy:amoxicillin:Penicillin': 'tolerated it last year' } });
  assert.equal(made.status, 201);
  assert.equal(made.body.prescription.checks.warnings[0].reason, 'tolerated it last year');
  assert.equal((await doctor(`${rx}/${made.body.prescription.id}/print`)).body.prescription.checks, undefined);
  // now on record as current
  assert.ok((await keys(AMOXICILLIN)).includes('duplicate:amoxicillin'));
  assert.deepEqual(await keys(WARFARIN), ['interaction:amoxicillin+warfarin']);
  await doctor(`${rx}/${made.body.prescription.id}/cancel`, { reason: 'written in error' });
  assert.deepEqual(await keys(WARFARIN), []);
});
