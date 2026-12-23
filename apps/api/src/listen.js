// HTTP on this machine, or HTTPS when a certificate is given. Plain HTTP is never offered to the network.
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');

const LOCAL = new Set(['127.0.0.1', '::1', 'localhost']);

function createServer(app, host, env = process.env) {
  const { EMR_TLS_CERT: cert, EMR_TLS_KEY: key } = env;
  if (Boolean(cert) !== Boolean(key)) throw new Error('Set both EMR_TLS_CERT and EMR_TLS_KEY, or neither.');
  if (cert) return https.createServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(key), minVersion: 'TLSv1.2' }, app);
  if (!LOCAL.has(host)) throw new Error('To listen beyond this machine, set EMR_TLS_CERT and EMR_TLS_KEY.');
  return http.createServer(app);
}

module.exports = { createServer };
