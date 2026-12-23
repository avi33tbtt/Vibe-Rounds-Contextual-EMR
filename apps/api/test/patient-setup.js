// A doctor, the demo form, and joined patients with assigned fields.
const fs = require('node:fs');
const path = require('node:path');
const { testApp } = require('./test-app');
const { patientClient } = require('./patient-client');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');

async function patientSetup(t) {
  const { pool, signIn, server } = await testApp(t);
  await (await signIn('admin'))('/forms', { text });
  const doctor = await signIn('doctor');
  const phr = patientClient(server);
  async function addPatient(username, fieldIds = ['fpg', 'weight', 'hypo'], start = '2026-01-01') {
    const id = (await doctor('/patients', { name: `Synthetic ${username}`, gender: 'unknown', age: 40 })).body.patient.id;
    await doctor(`/patients/${id}/assignments`, { formId: 'dm2-monitoring', version: '0.1.0', fieldIds, frequency: 'daily', start });
    const { code } = (await doctor(`/patients/${id}/invite`, {})).body;
    const { token } = (await phr('/join', { code, username, password: 'made-up-pass' })).body;
    const tasks = (await phr('/tasks', undefined, token)).body.tasks;
    const task = (fieldId) => tasks.find((x) => x.field.id === fieldId).assignmentId;
    return { id, token, tasks, task };
  }
  return { pool, doctor, phr, addPatient, server };
}

module.exports = { patientSetup };
