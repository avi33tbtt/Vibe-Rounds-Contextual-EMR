const { createApp } = require('./app');
const { createPool } = require('./db');

const port = Number(process.env.PORT) || 3000;
// local only until sign-in exists (E1)
const host = process.env.HOST || '127.0.0.1';

createApp({ pool: createPool() }).listen(port, host, (err) => {
  if (err) throw err;
  console.log(`api on http://${host}:${port}`);
});
