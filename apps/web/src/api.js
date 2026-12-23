// Every save goes through send. A save is never assumed done: without an answer the caller gets an
// error, and trying the same save again carries the same key, so the server does it once.
export const TIMEOUT_MS = 20000;
const unsure = new Map();
const LOST = 'No answer from the server, so this may not be saved. Your entry is still here: try again.';

export async function send(path, { body, type, signature = body } = {}) {
  const save = body !== undefined;
  const id = `${path} ${signature}`;
  const key = save ? unsure.get(id) ?? crypto.randomUUID() : null;
  if (save) unsure.set(id, key);
  let res;
  let data;
  try {
    res = await fetch(`/api${path}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(save && { method: 'POST', headers: { 'Content-Type': type, 'Idempotency-Key': key }, body })
    });
    data = await res.json();
  } catch (err) {
    // an error page that is not JSON still has a status; anything else is a lost connection
    if (!res || res.ok || err.name !== 'SyntaxError') throw new Error(save ? LOST : 'The server cannot be reached.');
    data = {};
  }
  // after a server error or a save still running, the next try must not count as a new one
  if (res.status < 500 && !data.pending) unsure.delete(id);
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { matches: data.matches, checks: data.checks });
  return data;
}

export const api = (path, body) => send(path, body === undefined ? {} : { body: JSON.stringify(body), type: 'application/json' });
