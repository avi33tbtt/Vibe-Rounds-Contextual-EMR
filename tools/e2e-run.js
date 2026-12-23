// One visit from diagnosis to export, over HTTP against a running server with demo data. Stops at the first wrong step.
// usage: EMR_PASSWORD=... node tools/e2e-run.js http://127.0.0.1:3000
const assert = require('node:assert/strict');

const base = `${process.argv[2] || 'http://127.0.0.1:3000'}/api`;
const password = process.env.EMR_PASSWORD;
const done = [];
const step = (text) => done.push(`${done.length + 1}. ${text}`);

async function call(path, body, headers = {}) {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body)
  });
  const text = await res.text();
  assert.ok(res.ok, `${path}: ${res.status} ${text}`);
  return { body: JSON.parse(text), res };
}

async function main() {
  const login = await call('/auth/login', { username: 'demo-doctor', password });
  const cookie = login.res.headers.get('set-cookie').split(';')[0];
  const doctor = async (path, body) => (await call(path, body, { cookie })).body;
  step('Doctor signs in.');

  const name = `Demo Run ${Date.now()}`;
  const { patient } = await doctor('/patients', { name, gender: 'female', birthDate: '1970-05-05' });
  const at = `/patients/${patient.id}`;
  step(`Registers a synthetic patient (${patient.mrn}).`);
  await doctor(`${at}/records/diagnosis`, { concept: { system: 'http://snomed.info/sct', code: '44054006' } });
  step('Records type 2 diabetes.');
  const offer = (await doctor(`${at}/offers`)).offers.find((o) => o.formId === 'dm2-monitoring');
  assert.ok(offer, 'form offered');
  step(`Is offered "${offer.title}" ${offer.version} because of that diagnosis.`);
  const form = { formId: offer.formId, version: offer.version };
  const { response } = await doctor(`${at}/responses`, { ...form, answers: { fpg: 310, weight: 70, height: 160, sbp: 138, dbp: 88 } });
  assert.equal(response.answers.bmi, 27.3);
  assert.equal(response.flags.length, 1);
  step(`Fills it: ${response.records.length} records saved, BMI 27.3 worked out, 1 draft warning on glucose.`);

  await doctor(`${at}/assignments`, { ...form, fieldIds: ['fpg'], frequency: 'daily' });
  const { code } = await doctor(`${at}/invite`, {});
  step('Asks for daily fasting glucose and makes an invite.');
  const { token } = (await call('/patient/join', { code, username: `run-${Date.now()}`, password })).body;
  const auth = { authorization: `Bearer ${token}` };
  const [task] = (await call('/patient/tasks', null, auth)).body.tasks;
  const taken = new Date().toISOString();
  const sent = (await call('/patient/submit', { entries: [{ id: `run-entry-${Date.now()}`, assignmentId: task.assignmentId, value: 142, effective: taken }] }, auth)).body;
  assert.equal(sent.results[0].status, 'saved');
  step('Patient joins, sees the task and sends 142 mg/dL.');

  const fpg = (await doctor(`${at}/trends/${form.formId}/${form.version}`)).series.find((s) => s.fieldId === 'fpg');
  assert.deepEqual(fpg.points.map((p) => [p.value, Boolean(p.reported)]), [[310, false], [142, true]]);
  step('Doctor sees both values on one trend, the second marked patient-reported.');

  const out = await doctor('/exports', { format: 'bundle', scope: 'selected', patientIds: [patient.id] });
  const all = out.entry.map((e) => e.resource);
  const count = (type) => all.filter((r) => r.resourceType === type).length;
  assert.ok(!JSON.stringify(out).includes(name) && !JSON.stringify(out).includes(patient.id), 'no name or id');
  assert.equal(count('Condition'), 1);
  assert.equal(count('Observation'), response.records.length + 1);
  assert.equal(all.filter((r) => r.meta?.tag?.[0]?.code === 'patient-reported').length, 1);
  step(`Exports de-identified: ${count('Patient')} patient, ${count('Condition')} condition, ${count('Observation')} observations (1 patient-reported); no name or id.`);
  console.log(done.join('\n'));
}

main().catch((err) => { console.log(done.join('\n')); console.error(err.message); process.exit(1); });
