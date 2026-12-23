// AES-256-GCM for secrets kept in the database. The key stays outside it, in EMR_DATA_KEY.
const crypto = require('node:crypto');

function dataKey(env) {
  const key = Buffer.from(env.EMR_DATA_KEY || '', 'base64');
  if (key.length !== 32) throw Object.assign(new Error('Set EMR_DATA_KEY (32 random bytes, base64) to use two-step sign-in.'), { status: 409 });
  return key;
}

function seal(text, env) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', dataKey(env), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}

function open(sealed, env) {
  const raw = Buffer.from(sealed, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', dataKey(env), raw.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

module.exports = { seal, open };
