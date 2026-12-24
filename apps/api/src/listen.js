// HTTP on this machine, or HTTPS when a certificate is given. Plain HTTP reaches the network only
// behind a proxy that ends TLS (Render, or EMR_BEHIND_PROXY=on).
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');

const LOCAL = new Set(['127.0.0.1', '::1', 'localhost']);

const behindProxy = (env = process.env) => env.EMR_BEHIND_PROXY === 'on' || env.RENDER === 'true';

function createServer(app, host, env = process.env) {
  const { EMR_TLS_CERT: cert, EMR_TLS_KEY: key } = env;
  if (Boolean(cert) !== Boolean(key)) throw new Error('Set both EMR_TLS_CERT and EMR_TLS_KEY, or neither.');
  if (cert) return https.createServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(key), minVersion: 'TLSv1.2' }, app);
  if (!LOCAL.has(host) && !behindProxy(env)) throw new Error('To listen beyond this machine, set EMR_TLS_CERT and EMR_TLS_KEY.');
  return http.createServer(app);
}

module.exports = { createServer, behindProxy };
