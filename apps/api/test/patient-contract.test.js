// The fixtures the PHR and CIP build against must match what the API really does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { skip } = require('./test-db');
const { patientSetup } = require('./patient-setup');

const dir = path.join(__dirname, '../../../packages/core/fixtures/patient-api');
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'));
// "<...>" stands for any value of the right kind
const same = (real, shown, where) => {
  if (typeof shown === 'string' && /^<.*>$/.test(shown)) return assert.equal(typeof real, 'string', where);
  if (shown && typeof shown === 'object') {
    assert.deepEqual(Object.keys(real).sort(), Object.keys(shown).sort(), `keys of ${where}`);
    return Object.keys(shown).forEach((k) => same(real[k], shown[k], `${where}.${k}`));
  }
  return assert.equal(real, shown, where);
};

test('the patient API answers as its fixtures say', { skip }, async (t) => {
  const { doctor, phr } = await patientSetup(t);
  const id = (await doctor('/patients', { name: 'Synthetic Contract', gender: 'unknown', age: 40 })).body.patient.id;
  await doctor(`/patients/${id}/assignments`, { formId: 'dm2-monitoring', version: '0.1.0', fieldIds: ['fpg'], frequency: 'daily', start: '2026-01-01' });
  const { code } = (await doctor(`/patients/${id}/invite`, {})).body;

  let token;
  for (const name of ['error', 'join', 'login', 'tasks', 'submit', 'history']) {
    const f = read(name);
    const request = f.request && { ...f.request, ...(name === 'join' && { code }) };
    const res = await phr(f.path.replace('/api/patient', ''), request, f.auth ? token : undefined);
    assert.equal(res.status, f.status, name);
    same(res.body, f.response, name);
    token = res.body.token || token;
  }
});
