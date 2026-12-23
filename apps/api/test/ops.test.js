const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { execFileSync, spawnSync } = require('node:child_process');
const { skip, testDb } = require('./test-db');
const { createApp } = require('../src/app');
const { migrate } = require('../src/migrate');
const { alert, scrub } = require('../src/ops/alerts');

const listen = async (t, server) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
};

test('an alert is posted once, without ids', async (t) => {
  const got = [];
  const url = await listen(t, http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => { got.push(JSON.parse(body)); res.end(); });
  }));
  assert.equal(scrub('/api/patients/0b0e5c2a-1111-4222-8333-123456789abc/records/12?q=name'), '/api/patients/:id/records/:id');
  const env = { EMR_ALERT_URL: url };
  assert.equal(await alert('server.error', { path: '/api/x' }, env), true);
  assert.equal(await alert('server.error', { path: '/api/x' }, env), false);
  assert.deepEqual([got.length, got[0].event], [1, 'server.error']);
});

test('health answers 503 when the database is down', async (t) => {
  const pool = { query: () => Promise.reject(new Error('down')) };
  const url = await listen(t, http.createServer(createApp({ pool })));
  assert.equal((await fetch(`${url}/api/health`)).status, 503);
});

test('a failed migration leaves the database as it was', { skip }, async (t) => {
  const pool = await testDb(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-mig-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.writeFileSync(path.join(dir, '900_first.sql'), 'create table half_done (id int);');
  fs.writeFileSync(path.join(dir, '901_broken.sql'), 'create tabel nothing;');
  await assert.rejects(migrate(pool, dir));
  assert.equal((await pool.query("select to_regclass('half_done') as t")).rows[0].t, null);
  assert.equal((await pool.query("select count(*)::int as n from schema_migration where name like '9%'")).rows[0].n, 0);
});

test('a failed upgrade step puts the old code back', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-up-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const [origin, site, bin] = ['origin', 'site', 'bin'].map((n) => path.join(root, n));
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'pipe' });
  fs.mkdirSync(path.join(origin, 'tools'), { recursive: true });
  fs.mkdirSync(bin);
  fs.copyFileSync(path.join(__dirname, '../../../tools/upgrade.sh'), path.join(origin, 'tools/upgrade.sh'));
  fs.writeFileSync(path.join(origin, 'tools/backup.sh'), '#!/bin/sh\necho backed-up\n');
  fs.chmodSync(path.join(origin, 'tools/upgrade.sh'), 0o755);
  fs.chmodSync(path.join(origin, 'tools/backup.sh'), 0o755);
  fs.writeFileSync(path.join(origin, 'version'), 'old');
  git(origin, 'init', '-q');
  git(origin, 'add', '-A');
  git(origin, 'commit', '-qm', 'old');
  git(root, 'clone', '-q', origin, site);
  fs.writeFileSync(path.join(origin, 'version'), 'new');
  git(origin, 'commit', '-qam', 'new');
  // stands in for npm: the migration fails
  fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\n[ "$2" != migrate ]\n', { mode: 0o755 });
  const res = spawnSync('tools/upgrade.sh', [root], {
    cwd: site, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, DATABASE_URL: 'unused' }, encoding: 'utf8'
  });
  assert.equal(res.status, 1, res.stderr);
  assert.match(res.stderr, /old version restored/);
  assert.equal(fs.readFileSync(path.join(site, 'version'), 'utf8'), 'old');
});
