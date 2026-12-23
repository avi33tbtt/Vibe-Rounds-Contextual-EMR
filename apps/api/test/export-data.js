// Made-up patient with one record of every kind, for the export tests.
const { loadDemo } = require('../src/load-demo');
const { testApp } = require('./test-app');

const NAME = 'Zed Testperson';
const PHONE = '9800000000';
const BIRTH = '1970-04-05';
const FREE = 'FREETEXT';

async function seeded(t) {
  const { pool, signIn } = await testApp(t);
  await loadDemo(pool);
  const doctor = await signIn('doctor');
  const { patient } = (await doctor('/patients', { name: NAME, gender: 'unknown', age: 40, phone: PHONE, birthDate: BIRTH })).body;
  const add = async (kind, body) => (await doctor(`/patients/${patient.id}/records/${kind}`, body)).body.record;
  const dm2 = { system: 'http://snomed.info/sct', code: '44054006' };
  const visit = await add('encounter', { start: '2026-01-05' });
  await add('diagnosis', { concept: dm2, onset: BIRTH, encounterId: visit.id });
  await add('observation', { concept: { system: 'http://loinc.org', code: '4548-4' }, value: '7.4', unit: '%' });
  await add('observation', { concept: { text: `${FREE} sign` }, value: `${FREE} value` });
  await add('procedure', { concept: { text: `${FREE} procedure` } });
  await add('immunization', { concept: { text: `${FREE} vaccine` } });
  await add('medication', { concept: { text: `${FREE} medicine` }, dosage: `${FREE} dose` });
  await add('allergy', { concept: { text: `${FREE} substance` }, reaction: `${FREE} rash`, severity: 'mild' });
  const wrong = await add('observation', { concept: { system: 'http://loinc.org', code: '4548-4' }, value: '99', unit: '%' });
  await doctor(`/patients/${patient.id}/records/observation/${wrong.id}/entered-in-error`, { reason: 'mistake' });
  return { pool, signIn, doctor, patient, add, wrong };
}

module.exports = { seeded, NAME, PHONE, BIRTH, FREE };
