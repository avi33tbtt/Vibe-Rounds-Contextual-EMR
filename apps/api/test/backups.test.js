const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { skip } = require('./test-db');
const { backupIfDue } = require('../src/ops/backups');

test('a due backup is encrypted, a fresh one is left, and old ones go', { skip }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-backup-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const key = path.join(dir, 'key');
  fs.writeFileSync(key, 'synthetic backup key');
  const env = { EMR_BACKUP_DIR: dir, EMR_BACKUP_KEEP: '2', DATABASE_URL: process.env.TEST_DATABASE_URL, BACKUP_KEY_FILE: key };
  for (const name of ['emr-20000101T000000Z.dump', 'emr-20000102T000000Z.dump']) {
    fs.writeFileSync(path.join(dir, name), '');
    fs.utimesSync(path.join(dir, name), new Date(0), new Date(0));
  }
  const file = await backupIfDue(env);
  assert.match(file, /\.dump\.enc$/);
  assert.equal(fs.readFileSync(file).subarray(0, 8).toString(), 'Salted__');
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('emr-')).sort(), ['emr-20000102T000000Z.dump', path.basename(file)]);
  assert.equal(await backupIfDue(env), null);
  const plain = path.join(dir, 'plain');
  execFileSync('openssl', ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-pass', `file:${key}`, '-in', file, '-out', plain]);
  assert.equal(fs.readFileSync(plain).subarray(0, 5).toString(), 'PGDMP');
});
