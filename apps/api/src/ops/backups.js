// Backups while the server runs: one when the newest is too old, and old ones removed.
// Off unless EMR_BACKUP_DIR is set.
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const run = promisify(execFile);
const SCRIPT = path.join(__dirname, '../../../../tools/backup.sh');
const NAME = /^emr-\d{8}T\d{6}Z\.dump(\.enc)?$/;
const HOUR = 3600000;

const settings = (env) => ({
  dir: env.EMR_BACKUP_DIR,
  hours: Number(env.EMR_BACKUP_HOURS) || 24,
  keep: Number(env.EMR_BACKUP_KEEP) || 14
});

// names sort by time
const list = async (dir) => (await fs.readdir(dir).catch(() => [])).filter((f) => NAME.test(f)).sort();

async function backupIfDue(env = process.env, now = Date.now()) {
  const { dir, hours, keep } = settings(env);
  if (!dir) return null;
  const newest = (await list(dir)).at(-1);
  if (newest && now - (await fs.stat(path.join(dir, newest))).mtimeMs < hours * HOUR) return null;
  const { stdout } = await run('sh', [SCRIPT, dir], { env: { ...process.env, ...env } });
  for (const old of (await list(dir)).slice(0, -keep)) await fs.rm(path.join(dir, old));
  return stdout.trim();
}

function scheduleBackups(env = process.env, onError = (err) => console.error('backup failed:', err.message)) {
  if (!env.EMR_BACKUP_DIR) return;
  const tick = () => backupIfDue(env).catch(onError);
  tick();
  // looks often, so a failed or missed backup is tried again soon
  setInterval(tick, HOUR / 4).unref();
}

module.exports = { backupIfDue, scheduleBackups };
