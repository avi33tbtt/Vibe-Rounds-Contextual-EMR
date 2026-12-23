const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

const HBA1C = { system: 'http://loinc.org', code: '4548-4' };

async function orderSetup(t) {
  const app = await testApp(t);
  await loadDemo(app.pool);
  const doctor = await app.signIn('doctor');
  const nurse = await app.signIn('nurse');
  const patient = (await doctor('/patients', { name: 'Synthetic Order', gender: 'female', age: 50 })).body.patient.id;
  const base = `/patients/${patient}`;
  const visitId = (await doctor(`${base}/visits`, {})).body.id;
  const order = async (concept = HBA1C, category = 'lab') => (await doctor(`${base}/orders`, { visitId, category, concept })).body.id;
  return { ...app, doctor, nurse, patient, base, visitId, order };
}

module.exports = { orderSetup, HBA1C };
