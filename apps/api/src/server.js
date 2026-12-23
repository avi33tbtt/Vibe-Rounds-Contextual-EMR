const { createApp } = require('./app');
const { createPool } = require('./db');
const { migrate } = require('./migrate');
const { createServer } = require('./listen');
const { scheduleBackups } = require('./ops/backups');
const { alert } = require('./ops/alerts');

const port = Number(process.env.PORT) || 3000;
// beyond this machine only with TLS, see listen.js
const host = process.env.HOST || '127.0.0.1';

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
