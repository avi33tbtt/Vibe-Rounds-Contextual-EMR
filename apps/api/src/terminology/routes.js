// Terminology screen API: files, one load job at a time, loaded releases, remove.
// Writes only need JSON or octet-stream bodies, so another web site cannot send them without a preflight.
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { bad, terminologyDir, resolveInside, readLines } = require('./files');
const { TYPES, detectType } = require('./formats');
const { loadFile } = require('./load');
const { loadFromBundle } = require('./from-data');
const { audit } = require('../auth/audit');

const NAME_OK = /^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(txt|csv|rrf|json)(\.gz)?$/i;
const BUNDLE = 'fhir-bundle';
const text = (v) => (typeof v === 'string' ? v.trim().slice(0, 300) : '');

async function listFiles(env) {
  let names;
  try { names = fs.readdirSync(terminologyDir(env)).sort(); } catch { return []; }
  const files = [];
  for (const name of names) {
    if (!NAME_OK.test(name)) continue;
    let real;
    try { real = resolveInside(name, env); } catch { continue; }
    let first = '';
    if (/\.csv(\.gz)?$/i.test(name)) {
      try { for await (const line of readLines(real)) { first = line; break; } } catch { /* no hint */ }
    }
    const type = /\.json(\.gz)?$/i.test(name) ? BUNDLE : detectType(name, first);
    files.push({ name, size: fs.statSync(real).size, type });
  }
  return files;
}

async function receive(req, name, env) {
  if (!NAME_OK.test(name)) throw bad('Use letters, digits, dot, dash or underscore, ending in .txt, .csv, .rrf or .json (optionally .gz).');
  if (!req.is('application/octet-stream')) throw bad('Send the file as application/octet-stream.', 415);
  const dir = terminologyDir(env);
  const limit = Number(env.TERMINOLOGY_MAX_BYTES) || 2 * 1024 ** 3;
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, name);
  if (fs.existsSync(target)) throw bad('A file with this name is already in the folder.', 409);
  const part = `${target}.${crypto.randomBytes(4).toString('hex')}.part`;
  let size = 0;
  const count = new Transform({ transform(chunk, _enc, done) {
    size += chunk.length;
    done(size > limit ? bad('The file is too large.', 413) : null, chunk);
  } });
  try {
    await pipeline(req, count, fs.createWriteStream(part, { flags: 'wx' }));
    if (!size) throw bad('The file is empty.');
    fs.renameSync(part, target);
  } finally {
    fs.rmSync(part, { force: true });
  }
  return { name, size };
}

function terminologyRoutes(pool, env = process.env) {
  const router = express.Router();
  // the latest job only; it is lost on restart, the loaded releases are not
  let job = null;

  router.get('/files', async (_req, res) => {
    const types = Object.entries(TYPES).map(([id, t]) => ({ id, label: t.label, needsSystem: !t.system }));
    types.push({ id: BUNDLE, label: 'Codes from data (FHIR Bundle JSON)', needsSystem: false });
    res.json({ files: await listFiles(env), types });
  });

  router.post('/files', async (req, res) => {
    const saved = await receive(req, String(req.query.name || ''), env);
    await audit(pool, req.user, 'terminology.upload', saved);
    res.status(201).json(saved);
  });

  router.get('/sources', async (_req, res) => {
    const { rows } = await pool.query(
      `select s.id, s.name, s.kind, s.release, s.licence, s.loader, s.file_name as "file", s.loaded_at as "loadedAt",
              (select count(*)::int from concept c where c.source_id = s.id) as concepts, s.link_count as links
       from concept_source s order by s.loaded_at desc, s.id desc`
    );
    res.json({ sources: rows });
  });

  router.delete('/sources/:id', async (req, res) => {
    if (job?.status === 'running') throw bad('Wait for the running load to finish.', 409);
    if (!/^\d{1,9}$/.test(req.params.id)) throw bad('No such release.', 404);
    const { rows } = await pool.query('delete from concept_source where id = $1 returning name, release', [req.params.id]);
    if (!rows.length) throw bad('No such release.', 404);
    await audit(pool, req.user, 'terminology.remove', rows[0]);
    res.status(204).end();
  });

  router.get('/job', (_req, res) => res.json({ job }));

  router.post('/load', express.json({ limit: '10kb' }), async (req, res) => {
    const body = req.body;
    if (!body) throw bad('Send JSON.', 415);
    if (job?.status === 'running') throw bad('Another load is still running.', 409);
    const options = Object.fromEntries(['file', 'type', 'system', 'release', 'licence'].map((k) => [k, text(body[k])]));
    options.replace = body.replace === true;
    const current = { file: options.file, type: options.type, status: 'running', error: null, result: null };
    job = current;
    const { file, type, replace } = options;
    await audit(pool, req.user, 'terminology.load', { file, type, replace });
    const work = options.type === BUNDLE ? loadFromBundle(pool, options.file, env) : loadFile(pool, options, env);
    work.then(
      (result) => Object.assign(current, { status: 'done', result }),
      (err) => {
        // our own messages are safe to show; database errors are only logged
        if (!err.status) console.error('terminology load:', err.message);
        Object.assign(current, { status: 'failed', error: err.status ? err.message : 'The load failed. Nothing was changed.' });
      }
    );
    res.status(202).json({ job });
  });

  return router;
}

module.exports = { terminologyRoutes };
