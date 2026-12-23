const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { testDb, skip } = require('./test-db');
const { searchOnline } = require('../src/terminology/online');
const { loadFromBundle } = require('../src/terminology/from-data');
const { searchConcepts } = require('../src/concepts');

const on = { EMR_ONLINE_TERMINOLOGY: 'on' };

test('test servers are off by default', async () => {
  const result = await searchOnline({ q: 'diabetes' }, { env: {}, fetchImpl: () => assert.fail('called out') });
  assert.deepEqual(result, { enabled: false, concepts: [], failed: [] });
});

test('a failing or slow server is reported and the others still answer', async () => {
  const fetchImpl = async (url, { signal }) => {
    if (url.includes('loinc_items')) return { ok: true, json: async () => [1, ['X-1'], null, [['X-1', 'Made-up']]] };
    if (url.includes('icd10cm')) return { ok: false, status: 500 };
    if (url.includes('drugs.json')) throw new Error('offline');
    // keeps the process alive until the timeout signal fires
    return new Promise((_resolve, reject) => {
      const hold = setTimeout(() => {}, 1000);
      signal.addEventListener('abort', () => { clearTimeout(hold); reject(signal.reason); });
    });
  };
  const result = await searchOnline({ q: 'made' }, { env: on, fetchImpl, timeoutMs: 30 });
  assert.deepEqual(result.concepts.map((c) => [c.code, c.sourceKind]), [['X-1', 'server']]);
  assert.equal(result.failed.length, 3);
});

test('codes from a bundle are added as a data source', { skip }, async (t) => {
  const pool = await testDb(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-data-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { EMR_TERMINOLOGY_DIR: dir };
  const entry = (code) => ({ resource: { resourceType: 'Condition', code } });
  fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify({ resourceType: 'Bundle', entry: [
    entry({ coding: [{ system: 'urn:t', code: 'D1' }], text: 'Made-up from data' }),
    entry({ text: 'Uncoded, so not added' }),
    entry({ coding: [{ system: 'urn:t', code: 'D2' }] })
  ] }));
  assert.equal((await loadFromBundle(pool, 'b.json', env)).concepts, 1);
  assert.equal((await loadFromBundle(pool, 'b.json', env)).concepts, 0);
  const [hit] = await searchConcepts(pool, { q: 'from data' });
  assert.deepEqual([hit.code, hit.sourceKind], ['D1', 'data']);
  fs.writeFileSync(path.join(dir, 'bad.json'), '{');
  await assert.rejects(loadFromBundle(pool, 'bad.json', env), { status: 400 });
});
