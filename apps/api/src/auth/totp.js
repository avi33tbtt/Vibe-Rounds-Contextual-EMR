// Time-based one-time codes (RFC 6238, SHA-1, 6 digits, 30 seconds), as authenticator apps expect.
const crypto = require('node:crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(bytes) {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) || []).map((g) => ALPHABET[parseInt(g.padEnd(5, '0'), 2)]).join('');
}

function unbase32(text) {
  const bits = [...text].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2)));
}

const stepAt = (ms) => Math.floor(ms / 30000);

function codeFor(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', unbase32(secret)).update(counter).digest();
  const at = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1000000).padStart(6, '0');
}

// the step the code belongs to, allowing one step of clock drift; 0 when wrong or already used
function matchStep(secret, code, used = 0, now = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return 0;
  const step = stepAt(now);
  return [step - 1, step, step + 1].find((s) => s > used && codeFor(secret, s) === code) || 0;
}

const newSecret = () => base32(crypto.randomBytes(20));

module.exports = { newSecret, codeFor, matchStep, stepAt, base32 };
