// Files in the terminology folder: only regular files inside it can be read. Ported from the Cohort app.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const readline = require('node:readline');

const NOT_THERE = 'That file is not in the terminology folder.';
const bad = (message, status = 400) => Object.assign(new Error(message), { status });

const terminologyDir = (env = process.env) =>
  path.resolve(env.EMR_TERMINOLOGY_DIR || path.join(__dirname, '../../../../terminology-files'));

// one message for missing, outside, link out and not-a-file: it never reveals what exists elsewhere
function resolveInside(name, env) {
  try {
    if (typeof name !== 'string' || !name) throw new Error('name');
    const root = fs.realpathSync(terminologyDir(env));
    const real = fs.realpathSync(path.resolve(root, name));
    const rel = path.relative(root, real);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !fs.statSync(real).isFile()) throw new Error('outside');
    return real;
  } catch {
    throw bad(NOT_THERE);
  }
}

// plain or .gz, without the byte order mark
async function* readLines(file) {
  const raw = fs.createReadStream(file);
  let input = raw;
  if (/\.gz$/i.test(file)) {
    input = zlib.createGunzip();
    raw.on('error', (err) => input.destroy(err));
    raw.pipe(input);
  }
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  let first = true;
  try {
    for await (const line of lines) {
      yield first ? line.replace(/^\uFEFF/, '') : line;
      first = false;
    }
  } catch {
    throw bad('The file could not be read. Is it a complete .gz file?');
  } finally {
    lines.close();
    raw.destroy();
  }
}

async function sha256(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

module.exports = { NOT_THERE, bad, terminologyDir, resolveInside, readLines, sha256 };
