const test = require('node:test');
const assert = require('node:assert/strict');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');

const PDF = Buffer.from('%PDF-1.4 synthetic');

test('file access follows patient permission', { skip }, async (t) => {
  const { pool, signIn, server } = await testApp(t);
  const doctor = await signIn('doctor');
  const desk = await signIn('frontdesk');
  const add = async (name) => (await doctor('/patients', { name, gender: 'other', age: 30, confirmNew: true })).body.patient.id;
  const [one, two] = [await add('Synthetic File A'), await add('Synthetic File B')];
  const root = `http://127.0.0.1:${server.address().port}/api`;
  const login = await fetch(`${root}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'test-doctor', password: 'made-up-pass' })
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const upload = (patient, name, body) => fetch(`${root}/patients/${patient}/attachments?name=${encodeURIComponent(name)}`,
    { method: 'POST', headers: { cookie, 'Content-Type': 'application/pdf' }, body });

  assert.equal((await upload(one, 'page.pdf', Buffer.from('<script>x</script>'))).status, 400, 'type comes from content');
  const made = await upload(one, 'report "1".pdf', PDF);
  assert.equal(made.status, 201);
  const { id } = await made.json();
  const path = `/patients/${one}/attachments/${id}`;

  const read = await fetch(root + path, { headers: { cookie } });
  assert.deepEqual(Buffer.from(await read.arrayBuffer()), PDF);
  assert.match(read.headers.get('content-disposition'), /^attachment/);
  assert.equal((await fetch(root + path)).status, 401);
  assert.equal((await desk(path)).status, 403);
  assert.equal((await doctor(`/patients/${two}/attachments/${id}`)).status, 404, 'not through another patient');
  assert.equal(Number((await pool.query("select count(*) from audit_log where action = 'attachment.read'")).rows[0].count), 1);

  const merged = await doctor('/merges', { sourceId: one, targetId: two, reason: 'same person' });
  assert.equal((await fetch(root + path, { headers: { cookie } })).status, 409);
  assert.equal((await fetch(`${root}/patients/${two}/attachments/${id}`, { headers: { cookie } })).status, 200);
  await doctor(`/merges/${merged.body.id}/undo`, {});

  assert.equal((await doctor(`${path}/remove`, {})).status, 400);
  assert.equal((await doctor(`${path}/remove`, { reason: 'wrong patient' })).status, 200);
  assert.equal((await fetch(root + path, { headers: { cookie } })).status, 404);
});

test('a referral and a certificate print from what was written', { skip }, async (t) => {
  const { pool, signIn } = await testApp(t);
  const doctor = await signIn('doctor');
  const nurse = await signIn('nurse');
  const patient = (await doctor('/patients', { name: 'Synthetic Letter', gender: 'female', age: 44 })).body.patient.id;
  const base = `/patients/${patient}`;
  await doctor(`${base}/records/diagnosis`, { concept: { text: 'Migraine' } });
  const referral = { kind: 'referral', to: 'Neurology', reason: 'Frequent headache' };
  assert.equal((await nurse(`${base}/letters`, referral)).status, 403);
  assert.equal((await doctor(`${base}/letters`, { kind: 'certificate', statement: 'x', from: '2026-01-05', to: '2026-01-01' })).status, 400);
  const { id } = (await doctor(`${base}/letters`, referral)).body.letter;
  await doctor(`${base}/records/diagnosis`, { concept: { text: 'Added later' } });
  const printed = (await doctor(`${base}/letters/${id}/print`)).body;
  assert.deepEqual(printed.letter.content.problems, ['Migraine']);
  await assert.rejects(pool.query("update letter set content = '{}'"), /cannot be changed/);
  assert.equal((await doctor(`${base}/letters/${id}/cancel`, { reason: 'wrong' })).status, 200);
  assert.equal((await doctor(`${base}/letters/${id}/print`)).status, 409);
});
