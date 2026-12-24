const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const { execFileSync } = require('node:child_process');
const { skip } = require('./test-db');
const { testApp } = require('./test-app');
const { codeFor, matchStep, stepAt, base32 } = require('../src/auth/totp');
const { createServer } = require('../src/listen');

test('codes match the RFC 6238 example and work once', () => {
  const secret = base32(Buffer.from('12345678901234567890'));
  assert.equal(codeFor(secret, stepAt(59000)), '287082');
  assert.equal(matchStep(secret, '287082', 0, 59000), 1);
  assert.equal(matchStep(secret, '287082', 1, 59000), 0);
});

test('HTTPS is served with a certificate, and plain HTTP stays on this machine', async (t) => {
  assert.throws(() => createServer(() => {}, '0.0.0.0', {}), /EMR_TLS_CERT/);
  // a hosting proxy ends TLS in front of the server
  for (const env of [{ RENDER: 'true' }, { EMR_BEHIND_PROXY: 'on' }]) {
    assert.doesNotThrow(() => createServer(() => {}, '0.0.0.0', env));
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-tls-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const env = { EMR_TLS_CERT: path.join(dir, 'cert.pem'), EMR_TLS_KEY: path.join(dir, 'key.pem') };
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-keyout', env.EMR_TLS_KEY, '-out', env.EMR_TLS_CERT], { stdio: 'ignore' });
  const server = createServer((_req, res) => res.end('ok'), '127.0.0.1', env).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const body = await new Promise((resolve, reject) => {
    https.get({ port: server.address().port, host: '127.0.0.1', servername: 'localhost', ca: fs.readFileSync(env.EMR_TLS_CERT), agent: false }, (res) => {
      res.setEncoding('utf8').once('data', resolve);
    }).on('error', reject);
  });
  assert.equal(body, 'ok');
});

test('two-step sign-in, a sealed secret, idle sessions and the required setting', { skip }, async (t) => {
  const env = { EMR_DATA_KEY: Buffer.alloc(32, 7).toString('base64') };
  const { signIn, pool, server } = await testApp(t, env);
  const nurse = await signIn('nurse');
  const login = (code) => fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test-nurse', password: 'made-up-pass', code })
  });
  const { secret } = (await nurse('/auth/mfa/setup', {})).body;
  const stored = (await pool.query("select mfa_secret from app_user where username = 'test-nurse'")).rows[0].mfa_secret;
  assert.ok(!stored.includes(secret), 'not readable in the database');
  assert.equal((await nurse('/auth/mfa/enable', { code: 'abc' })).status, 400);
  const now = stepAt(Date.now());
  assert.equal((await nurse('/auth/mfa/enable', { code: codeFor(secret, now) })).status, 200);

  assert.equal((await login()).status, 401);
  assert.equal((await login(codeFor(secret, now))).status, 401, 'a used code is refused');
  assert.equal((await login(codeFor(secret, now + 1))).status, 200);

  process.env.EMR_REQUIRE_MFA = 'on';
  t.after(() => delete process.env.EMR_REQUIRE_MFA);
  const doctor = await signIn('doctor');
  assert.equal((await doctor('/appointments')).status, 403);
  assert.equal((await doctor('/auth/me')).status, 200);
  delete process.env.EMR_REQUIRE_MFA;

  await pool.query("update session set last_seen = now() - interval '31 minutes'");
  assert.equal((await doctor('/auth/me')).status, 401, 'an idle session ends');
});
