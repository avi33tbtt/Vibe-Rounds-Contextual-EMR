const path = require('node:path');
const { createApp } = require('./app');
const { createPool } = require('./db');
const { migrate } = require('./migrate');
const { createServer, behindProxy } = require('./listen');
const { scheduleBackups } = require('./ops/backups');
const { alert } = require('./ops/alerts');

const port = Number(process.env.PORT) || 3000;
// beyond this machine only with TLS or behind a TLS proxy, see listen.js
const proxied = behindProxy();
const host = process.env.HOST || (proxied ? '0.0.0.0' : '127.0.0.1');
if (proxied) {
  // the proxy serves HTTPS, and this one service also serves the built screens
  process.env.EMR_SECURE_COOKIE ||= 'on';
  process.env.EMR_WEB_DIR ||= path.join(__dirname, '../../web/dist');
}

const pool = createPool();

async function start() {
  if (pool) await migrate(pool);
  if (pool) scheduleBackups(process.env, (err) => alert('backup.failed', { code: err.code }));
  const server = createServer(createApp({ pool }), host);
  server.on('error', (err) => {
    console.error(err.message);
    process.exit(1);
  });
  server.listen(port, host, () => console.log(`api on ${host}:${port}`));
}

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
