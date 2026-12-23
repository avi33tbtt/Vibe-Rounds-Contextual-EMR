const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { patientSetup } = require('./patient-setup');
const { readResources } = require('../src/export/resources');
const { deidentify, loadContext } = require('../src/export/deidentify');

test('a patient submits, repeats without duplicating, and sees only their own data', { skip }, async (t) => {
  const { pool, doctor, phr, addPatient } = await patientSetup(t);
  const one = await addPatient('patient-one');
  const two = await addPatient('patient-two');
  const today = new Date().toISOString().slice(0, 10);
  const entry = (id, assignmentId, value, more) => ({ id, assignmentId, value, effective: today, ...more });
  const send = (who, entries) => phr('/submit', { entries }, who.token);
  const statuses = async (who, entries) => (await send(who, entries)).body.results.map((r) => r.status);
  const count = async () => Number((await pool.query('select count(*) from observation')).rows[0].count);

  assert.equal(one.tasks.length, 3);
  assert.ok(!JSON.stringify(one.tasks).includes('Demo limit'), 'no rule wording');
  for (const path of ['/tasks', '/history']) assert.equal((await phr(path)).status, 401);
  assert.equal((await phr('/submit', { entries: [] })).status, 401);

  const batch = [entry('entry-0001', one.task('fpg'), 400), entry('entry-0002', one.task('weight'), 'heavy'), entry('entry-0003', one.task('hypo'), false)];
  const first = (await send(one, batch)).body;
  assert.deepEqual(first.results.map((r) => r.status), ['saved', 'rejected', 'saved']);
  assert.ok(!JSON.stringify(first).includes('Demo limit'), 'flags are not returned');
  assert.equal(await count(), 2);
  assert.deepEqual(await statuses(one, batch), ['duplicate', 'rejected', 'duplicate']);
  assert.deepEqual(await statuses(one, [entry('entry-0001', one.task('fpg'), 99)]), ['rejected'], 'an id is not reused');
  const same = entry('entry-0004', one.task('weight'), 70);
  const both = await Promise.all([statuses(one, [same]), statuses(one, [same])]);
  assert.deepEqual(both.flat().sort(), ['duplicate', 'saved']);
  assert.equal(await count(), 3);

  // another patient's task and history
  assert.deepEqual(await statuses(two, [entry('entry-0009', one.task('fpg'), 100)]), ['rejected']);
  assert.equal((await phr('/history', undefined, two.token)).body.entries.length, 0);
  const mine = (await phr(`/history?patientId=${two.id}`, undefined, one.token)).body.entries;
  assert.equal(mine.length, 3);
  assert.equal(mine.find((e) => e.id === 'entry-0001').value, 400);

  assert.deepEqual(await statuses(one, [entry('entry-0005', one.task('fpg'), 100, { effective: '2025-01-01' })]), ['rejected'], 'before the start');

  // the mark stays after a correction and in an export; entered in error shows in history
  const records = `/patients/${one.id}/records/observation`;
  const record = (await pool.query("select record_id as id from patient_entry where entry_id = 'entry-0001'")).rows[0].id;
  const fixed = await doctor(`${records}/${record}/correct`, { value: 140, reason: 'typing slip' });
  assert.equal(fixed.body.record.resource.meta.tag[0].code, 'patient-reported');
  const out = deidentify(await readResources(pool, [one.id]), await loadContext(pool));
  assert.equal(out.filter((r) => r.meta?.tag[0].code === 'patient-reported').length, 3);
  await doctor(`${records}/${record}/entered-in-error`, { reason: 'wrong' });
  const after = (await phr('/history', undefined, one.token)).body.entries;
  assert.equal(after.find((e) => e.id === 'entry-0001').enteredInError, true);

  // stopped: no new values from after the stop, but a repeat is still recognised
  await doctor(`/patients/${one.id}/assignments/${one.task('weight')}/stop`, {});
  assert.deepEqual(await statuses(one, [same]), ['duplicate']);
  const late = entry('entry-0006', one.task('weight'), 71, { effective: new Date().toISOString() });
  assert.deepEqual(await statuses(one, [late]), ['rejected']);
});
