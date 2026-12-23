// Every record of the facility as JSON lines, one {table, row} per line. Sign-in secrets are left out.
// The file names patients: it is for moving or keeping the facility's data, not for analysis.

// sessions, invites and the key behind pseudonyms stay in the database
const SKIP = new Set(['session', 'patient_session', 'patient_invite', 'export_key', 'schema_migration', 'request_key']);
const SECRET = /password|token_hash|mfa_secret/;

const encode = (row) => Object.fromEntries(Object.entries(row)
  .filter(([name]) => !SECRET.test(name))
  .map(([name, v]) => [name, Buffer.isBuffer(v) ? { base64: v.toString('base64') } : v]));

async function fullExport(client, write) {
  // one snapshot, so the tables agree with each other
  await client.query('begin isolation level repeatable read read only');
  try {
    const { rows: tables } = await client.query(
      "select table_name as name from information_schema.tables where table_schema = current_schema() and table_type = 'BASE TABLE' order by 1"
    );
    for (const { name } of tables) {
      if (SKIP.has(name)) continue;
      // names come from the database itself, quoted because some are SQL words
      const { rows } = await client.query(`select * from "${name}"`);
      for (const row of rows) write(`${JSON.stringify({ table: name, row: encode(row) })}\n`);
    }
  } finally {
    await client.query('rollback');
  }
}

module.exports = { fullExport };
