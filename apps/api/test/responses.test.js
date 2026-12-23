const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');

async function setup(t) {
  const { pool, signIn } = await testApp(t);
  await loadDemo(pool);
  const admin = await signIn('admin');
  await admin('/forms', { text });
  const doctor = await signIn('doctor');
  const { patient } = (await doctor('/patients', { name: 'Test Person', gender: 'unknown', age: 40 })).body;
  const at = `/patients/${patient.id}/responses`;
  const send = (answers, more) => doctor(at, { formId: 'dm2-monitoring', version: '0.1.0', answers, ...more });
  return { pool, signIn, admin, doctor, at, send };
}

test('records match the entries and an old response keeps its version', { skip }, async (t) => {
  const { pool, admin, doctor, at, send } = await setup(t);
  const saved = await send({ fpg: '126', weight: '80', hypo: 'true', hypo_severity: 'help' }, { effective: '2026-01-10' });
  assert.equal(saved.status, 201);
  const { rows } = await pool.query(`select code, value::float as value, unit, json_content as r,
    effective_date::date::text as day from observation order by id`);
  assert.deepEqual(rows.map((o) => [o.code, o.value, o.unit, o.day]), [
    ['1558-6', 126, 'mg/dL', '2026-01-10'], ['29463-7', 80, 'kg', '2026-01-10'],
    [null, null, null, '2026-01-10'], [null, null, null, '2026-01-10']]);
  assert.deepEqual([rows[2].r.valueBoolean, rows[3].r.valueString, rows[3].r.code.text], [true, 'Needed help', 'How severe']);

  const form = JSON.parse(text);
  await admin('/forms', { text: JSON.stringify({ ...form, version: '0.2.0' }) });
  const list = (await doctor(at)).body.responses;
  assert.deepEqual(list.map((r) => [r.version, r.answers]), [['0.1.0', saved.body.response.answers]]);
  await assert.rejects(pool.query("update form_response set answers = '{}'"), /cannot be changed/);
});

test('a hidden field is not saved and a wrong entry saves nothing', { skip }, async (t) => {
  const { pool, signIn, at, send } = await setup(t);
  const count = async () => (await pool.query('select (select count(*) from observation)::int as o, (select count(*) from form_response)::int as r')).rows[0];
  for (const answers of [{}, { nothing: 1 }, { fpg: '120', sbp: 'high' }, { sbp: '120.5' }]) {
    assert.equal((await send(answers)).status, 400, JSON.stringify(answers));
  }
  assert.equal((await send({ fpg: 100 }, { encounterId: 'other' })).status, 400);
  const desk = await signIn('frontdesk');
  assert.equal((await desk(at, {})).status, 403);
  assert.deepEqual(await count(), { o: 0, r: 0 });
  const saved = await send({ hypo: 'false', hypo_severity: 'help' });
  assert.deepEqual(saved.body.response.answers, { hypo: false });
  assert.deepEqual(await count(), { o: 1, r: 1 });
});

test('flags are returned and kept; another unit is stored as entered', { skip }, async (t) => {
  const { pool, doctor, at, send } = await setup(t);
  const low = await send({ fpg: 40 });
  assert.deepEqual(low.body.response.flags.map((f) => [f.fieldId, f.level, f.draft]), [['fpg', 'critical', true]]);
  const other = await send({ fpg: 7 }, { units: { fpg: 'mmol/L' } });
  assert.deepEqual(other.body.response.flags.map((f) => f.level), ['unit']);
  const { rows } = await pool.query('select value::float as value, unit from observation order by id desc limit 1');
  assert.deepEqual(rows[0], { value: 7, unit: 'mmol/L' });
  assert.deepEqual((await doctor(at)).body.responses.map((r) => r.flags.length), [1, 1]);
});

test('BMI is calculated by the server and saved; a sent value is ignored', { skip }, async (t) => {
  const { pool, send } = await setup(t);
  const saved = await send({ weight: 80, height: 170, bmi: 99 });
  assert.equal(saved.body.response.answers.bmi, 27.7);
  const { rows } = await pool.query("select value::float as value, unit from observation where code = '39156-5'");
  assert.deepEqual(rows, [{ value: 27.7, unit: 'kg/m2' }]);
  assert.equal((await send({ weight: 80, bmi: 30 })).body.response.answers.bmi, undefined);
});
