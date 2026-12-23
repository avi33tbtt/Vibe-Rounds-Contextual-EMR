const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { testDb, skip } = require('./test-db');
const { loadFile } = require('../src/terminology/load');
const { resolveInside, NOT_THERE } = require('../src/terminology/files');
const { searchConcepts } = require('../src/concepts');

const fixtures = path.join(__dirname, 'fixtures/terminology');
const env = { EMR_TERMINOLOGY_DIR: fixtures };
const samples = [
  ['sct2_Description_Snapshot-en_TEST.txt', 'snomed-descriptions', 2, 0],
  ['sct2_Relationship_Snapshot_TEST.txt', 'snomed-relationships', 0, 1],
  ['Loinc.csv', 'loinc', 2, 0],
  ['RXNCONSO.RRF', 'rxnorm-names', 2, 0],
  ['RXNREL.RRF', 'rxnorm-links', 0, 1],
  ['icd10cm_order_TEST.txt', 'icd10cm-order', 3, 2],
  ['local.csv', 'csv', 2, 1]
];

test('a made-up sample of each format loads and can be searched', { skip }, async (t) => {
  const pool = await testDb(t);
  for (const [file, type, concepts, links] of samples) {
    const result = await loadFile(pool, { file, type, system: 'urn:facility:test' }, env);
    assert.deepEqual([result.concepts, result.links], [concepts, links], type);
  }
  const first = async (q) => (await searchConcepts(pool, { q }))[0];
  assert.equal((await first('pretend pyrexia')).display, 'Made-up fever');
  assert.equal((await first('madeupol brand')).display, 'madeupol');
  assert.equal((await first('item, one')).code, 'LAB1');
  assert.equal(await first('made-up retired'), undefined);
  assert.equal(await first('inactive name'), undefined);
  const parent = await pool.query("select parent_code from concept_link where child_code = 'Z99.81'");
  assert.deepEqual(parent.rows, [{ parent_code: 'Z99.8' }]);
});

test('a bad file changes nothing', { skip }, async (t) => {
  const pool = await testDb(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-term-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const here = { EMR_TERMINOLOGY_DIR: dir };
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), data);
  write('good.csv', 'code,name\nA,Alpha\n');
  write('broken.csv', `code,name\n${Array.from({ length: 6000 }, (_, i) => `N${i},Name ${i}`).join('\n')}\nX,"open\n`);
  write('empty.csv', 'code,name\n');
  write('cut.csv.gz', zlib.gzipSync('code,name\nB,Beta\n').subarray(0, 15));
  const options = { type: 'csv', system: 'urn:t', replace: true };
  await loadFile(pool, { ...options, file: 'good.csv' }, here);
  const state = async () => (await pool.query('select s.sha256, c.code from concept c join concept_source s on s.id = c.source_id')).rows;
  const before = await state();
  for (const file of ['broken.csv', 'empty.csv', 'cut.csv.gz']) {
    await assert.rejects(loadFile(pool, { ...options, file }, here), { status: 400 }, file);
    assert.deepEqual(await state(), before, file);
  }
  await assert.rejects(loadFile(pool, { ...options, file: 'good.csv', type: 'loinc' }, here), /Loinc/);
  await assert.rejects(loadFile(pool, { ...options, file: 'good.csv', replace: false }, here), { status: 409 });
  assert.deepEqual(await state(), before);
});

test('only files inside the terminology folder can be read', () => {
  for (const name of ['missing.csv', '../load-file.test.js', '/etc/passwd', '', '.']) {
    assert.throws(() => resolveInside(name, env), { message: NOT_THERE }, name);
  }
});
