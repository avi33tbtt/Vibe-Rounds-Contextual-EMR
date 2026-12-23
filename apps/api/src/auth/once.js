// A save sent with an Idempotency-Key runs once. A repeat gets the first answer.
const crypto = require('node:crypto');

async function once(pool, req, res, next) {
  const sent = req.method === 'POST' && req.get('idempotency-key');
  if (!sent || req.onceDone) return next();
  req.onceDone = true;
  // tied to the user, the path and the query, so a key never answers another request
  const key = crypto.createHash('sha256').update(JSON.stringify([req.user.id, req.originalUrl, sent])).digest('hex');
  await pool.query("delete from request_key where at < now() - interval '1 day'");
  const claimed = await pool.query('insert into request_key (key) values ($1) on conflict do nothing', [key]);
  if (!claimed.rowCount) {
    const first = (await pool.query('select status, body from request_key where key = $1', [key])).rows[0];
    if (!first?.status) {
      return res.status(409).json({ error: 'This save is still running or was cut off. Check the record before entering it again.', pending: true });
    }
    return res.status(first.status).type('json').send(first.body ?? '');
  }
  const end = res.end;
  res.end = function store(chunk, ...rest) {
    res.end = end;
    // kept before the caller sees the answer; a refused save may be tried again
    const kept = res.statusCode < 400
      ? pool.query('update request_key set status = $2, body = $3 where key = $1', [key, res.statusCode, chunk ? String(chunk) : null])
      : pool.query('delete from request_key where key = $1', [key]);
    kept.catch((err) => console.error('request key:', err.message)).finally(() => end.call(res, chunk, ...rest));
    return res;
  };
  return next();
}

module.exports = { once };
