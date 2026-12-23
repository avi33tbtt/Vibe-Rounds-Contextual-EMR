const { orderSetup } = require('./order-setup');

async function wardSetup(t) {
  const app = await orderSetup(t);
  const admin = await app.signIn('admin');
  const ward = (await admin('/wards', { name: 'Synthetic ward' })).body.id;
  const beds = [];
  for (const label of ['A', 'B']) beds.push((await admin(`/wards/${ward}/beds`, { label })).body.id);
  const admit = async () => (await app.doctor('/inpatient', { patientId: app.patient, bedId: beds[0], reason: 'observation' })).body.id;
  return { ...app, admin, ward, beds, admit };
}

module.exports = { wardSetup };
