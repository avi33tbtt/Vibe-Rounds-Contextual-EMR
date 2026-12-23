// Tells someone when the server fails. Alerts carry no patient data: ids are cut from paths
// and error messages, which may quote values, are not sent.
const QUIET_MS = 10 * 60000;
const sent = new Map();

const scrub = (path) => path.split('?')[0].replace(/\/(\d+|[0-9a-f]{8}-[0-9a-f-]{27,})(?=\/|$)/gi, '/:id');

// posts to EMR_ALERT_URL; the same alert is sent at most once in ten minutes
async function alert(event, detail = {}, env = process.env, now = Date.now()) {
  const body = { app: 'contextual-emr', event, ...detail };
  console.error('ALERT', JSON.stringify(body));
  if (!env.EMR_ALERT_URL) return false;
  const key = JSON.stringify(body);
  if (now - (sent.get(key) ?? -QUIET_MS) < QUIET_MS) return false;
  sent.set(key, now);
  try {
    const res = await fetch(env.EMR_ALERT_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, at: new Date(now).toISOString() }), signal: AbortSignal.timeout(5000)
    });
    if (res.ok) return true;
  } catch { /* reported below */ }
  sent.delete(key);
  console.error('alert not delivered');
  return false;
}

module.exports = { alert, scrub };
