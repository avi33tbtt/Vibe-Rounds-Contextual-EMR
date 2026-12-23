const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

test('a switched-off module refuses its API and is reported to the screen', { skip }, async (t) => {
  const { signIn, server } = await testApp(t);
  const admin = await signIn('admin');
  const doctor = await signIn('doctor');
  const id = (await doctor('/patients', { name: 'Synthetic Module', gender: 'female', age: 50 })).body.patient.id;
  const paths = {
    appointments: ['/queue', '/appointments'], prescribing: [`/patients/${id}/prescriptions`], orders: ['/lab', '/LAB', `/patients/${id}/orders`, '/critical'],
    inpatient: ['/wards', '/inpatient'], billing: ['/billing/prices'], pharmacy: ['/pharmacy/stock'],
    'patient-app': [`/patients/${id}/assignments`, `/patients/${id}/invite`, `/patients/${id}/reported`, '/patient/tasks']
  };
  for (const [module, list] of Object.entries(paths)) {
    assert.equal((await admin('/facility/modules', { module, on: false })).status, 200);
    for (const path of list) {
      const caller = /billing|pharmacy/.test(path) ? admin : doctor;
      const res = await caller(path);
      assert.deepEqual([res.status, res.body.error], [403, 'This module is switched off.'], path);
    }
    assert.ok((await doctor('/auth/me')).body.off.includes(module));
    await admin('/facility/modules', { module, on: true });
  }
  assert.equal((await doctor('/lab')).body?.error, undefined);
  await admin('/facility/modules', { module: 'orders', on: false });
  assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/lab`)).status, 401, 'no sign-in is still 401');
});

test('the facility name and departments are set from the screen, by an admin only', { skip }, async (t) => {
  const { signIn } = await testApp(t);
  const admin = await signIn('admin');
  const doctor = await signIn('doctor');
  assert.equal((await doctor('/facility', { name: 'x' })).status, 403);
  await admin('/facility', { name: 'Synthetic Clinic' });
  assert.equal((await admin('/facility/departments', { name: 'Outpatient' })).status, 201);
  assert.equal((await admin('/facility/departments', { name: 'Outpatient' })).status, 409);
  const id = (await doctor('/patients', { name: 'Synthetic Card', gender: 'male', age: 20 })).body.patient.id;
  assert.equal((await doctor(`/patients/${id}/card`)).body.card.facility, 'Synthetic Clinic');
});
