const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { loadDemo } = require('../src/load-demo');

const text = fs.readFileSync(path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json'), 'utf8');
const entry = (version, body) => ({
  path: `emr/forms/dm2-monitoring/${version}.json`, id: 'dm2-monitoring', version,
  bytes: Buffer.byteLength(body), sha256: crypto.createHash('sha256').update(body).digest('hex')
});

test('Marketplace sync imports good files and refuses a tampered one', { skip }, async (t) => {
  const good = text;
  const listed = text.replace('"0.1.0"', '"0.2.0"');
  const files = {
    '/emr/manifest.json': JSON.stringify({ format: 'vcei-emr-manifest/1', files: [entry('0.1.0', good), entry('0.2.0', listed)] }),
    '/emr/forms/dm2-monitoring/0.1.0.json': good,
    // same length, one limit changed after the manifest was written
    '/emr/forms/dm2-monitoring/0.2.0.json': listed.replace('"value": 54', '"value": 45')
  };
  const market = http.createServer((req, res) => {
    res.statusCode = files[req.url] ? 200 : 404;
    res.end(files[req.url]);
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => market.once('listening', resolve));
  t.after(() => new Promise((resolve) => market.close(resolve)));

  const { pool, signIn } = await testApp(t, { MARKETPLACE_URL: `http://127.0.0.1:${market.address().port}` });
  const admin = await signIn('admin');
  const first = await admin('/forms/sync', {});
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.added, ['emr/forms/dm2-monitoring/0.1.0.json']);
  assert.deepEqual(first.body.refused.map((r) => r.path), ['emr/forms/dm2-monitoring/0.2.0.json']);
  assert.deepEqual((await pool.query('select version from form_definition')).rows, [{ version: '0.1.0' }]);
  assert.deepEqual((await admin('/forms/sync', {})).body.unchanged, ['emr/forms/dm2-monitoring/0.1.0.json']);
  assert.equal((await (await signIn('doctor'))('/forms/sync', {})).status, 403);
  delete files['/emr/manifest.json'];
  assert.equal((await admin('/forms/sync', {})).status, 424);
});

test('a Marketplace form is offered from the cached index without a patient code leaving', { skip }, async (t) => {
  const seen = [];
  const files = {
    '/emr/manifest.json': JSON.stringify({ format: 'vcei-emr-manifest/1', files: [entry('0.1.0', text)] }),
    '/emr/forms/dm2-monitoring/0.1.0.json': text
  };
  const market = http.createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.end(files[req.url]);
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => market.once('listening', resolve));
  t.after(() => new Promise((resolve) => market.close(resolve)));

  const { pool, signIn } = await testApp(t, { MARKETPLACE_URL: `http://127.0.0.1:${market.address().port}` });
  await loadDemo(pool);
  const admin = await signIn('admin');
  assert.equal((await admin('/forms/index', {})).body.available.length, 1);
  const doctor = await signIn('doctor');
  const id = (await doctor('/patients', { name: 'Test Person', gender: 'unknown', age: 40 })).body.patient.id;
  await doctor(`/patients/${id}/records/diagnosis`, { concept: { system: 'http://snomed.info/sct', code: '44054006' } });
  const offers = async () => (await doctor(`/patients/${id}/offers`)).body.offers;
  assert.deepEqual((await offers()).map((o) => [o.formId, o.installed]), [['dm2-monitoring', false]]);
  assert.equal((await pool.query('select 1 from form_definition')).rowCount, 0);
  // only the plain downloads of the refresh ever reached the Marketplace
  assert.deepEqual(seen, ['GET /emr/manifest.json', 'GET /emr/forms/dm2-monitoring/0.1.0.json']);
  assert.equal((await admin('/forms/install', { formId: 'dm2-monitoring', version: '0.1.0' })).status, 200);
  assert.deepEqual((await offers()).map((o) => o.installed), [true]);
});
