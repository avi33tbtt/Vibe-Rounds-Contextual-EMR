const { createApp } = require('./app');
const { createPool } = require('./db');
const { migrate } = require('./migrate');

const port = Number(process.env.PORT) || 3000;
// local only until sign-in exists (E1)
const host = process.env.HOST || '127.0.0.1';

const pool = createPool();

async function start() {
  if (pool) await migrate(pool);
  createApp({ pool }).listen(port, host, (err) => {
    if (err) throw err;
    console.log(`api on http://${host}:${port}`);
  });
}

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
