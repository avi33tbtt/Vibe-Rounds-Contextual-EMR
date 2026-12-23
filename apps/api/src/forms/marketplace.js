// Fetches the Marketplace's EMR forms. A file is imported only if it matches the size and checksum in the manifest.
// Nothing about patients is sent: these are plain GETs of public files.
const crypto = require('node:crypto');
const { importForm } = require('./import');
const { bad } = require('../records/values');

const BASE = 'https://raw.githubusercontent.com/avi33tbtt/Vibe-Rounds---Marketplace/main';
const PATH = /^emr\/forms\/([a-z0-9][a-z0-9-]*)\/(\d+\.\d+\.\d+)\.json$/;
const MAX = 500000;

async function download(base, path) {
  let res;
  try {
    res = await fetch(`${base}/${path}`, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  } catch { throw bad(`The Marketplace could not be reached for ${path}.`, 424); }
  if (res.status === 404) throw bad(`The Marketplace has no ${path}.`, 424);
  if (!res.ok) throw bad(`The Marketplace answered ${res.status} for ${path}.`, 424);
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX) throw bad(`${path} is too large.`, 424);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function syncForms(pool, { user, env = process.env } = {}) {
  const base = (env.MARKETPLACE_URL || BASE).replace(/\/+$/, '');
  if (!/^(https:\/\/|http:\/\/127\.0\.0\.1[:/])/.test(base)) throw bad('MARKETPLACE_URL must use https.', 424);
  let manifest;
  try { manifest = JSON.parse(await download(base, 'emr/manifest.json')); } catch (err) {
    if (err.status) throw err;
    throw bad('The Marketplace manifest is not valid JSON.', 424);
  }
  if (manifest?.format !== 'vcei-emr-manifest/1' || !Array.isArray(manifest.files) || manifest.files.length > 200) {
    throw bad('The Marketplace manifest has an unknown format.', 424);
  }
  const result = { added: [], unchanged: [], refused: [] };
  for (const entry of manifest.files) {
    const path = String(entry?.path);
    try {
      const [, id, version] = PATH.exec(path) || [];
      if (!id || id !== entry.id || version !== entry.version) throw bad('The path, id and version do not agree.');
      const bytes = await download(base, path);
      const digest = crypto.createHash('sha256').update(bytes).digest('hex');
      if (bytes.length !== entry.bytes || digest !== entry.sha256) throw bad('The file differs from the manifest. It was not imported.');
      const text = bytes.toString('utf8');
      let form;
      try { form = JSON.parse(text); } catch { throw bad('This is not valid JSON.'); }
      if (form?.id !== id || form?.version !== version) throw bad('The form inside has another id or version.');
      const { added } = await importForm(pool, text, { checksum: digest, user });
      result[added ? 'added' : 'unchanged'].push(path);
    } catch (err) {
      if (!err.status) throw err;
      result.refused.push({ path, reason: err.message });
    }
  }
  return result;
}

module.exports = { syncForms };
