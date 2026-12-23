const { hashPassword } = require('./password');
const { audit } = require('./audit');

const ROLES = ['admin', 'doctor', 'nurse', 'frontdesk'];
const bad = (message) => Object.assign(new Error(message), { status: 400 });

async function createUser(pool, { username, password, role }, by = null) {
  const name = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(name)) throw bad('A user name is 3 to 40 letters, digits, dot, dash or underscore.');
  if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw bad('A password has 10 to 200 characters.');
  if (!ROLES.includes(role)) throw bad(`A role is one of: ${ROLES.join(', ')}.`);
  const { rows } = await pool.query(
    'insert into app_user (username, password_hash, role) values ($1, $2, $3) on conflict (username) do nothing returning id, username, role',
    [name, await hashPassword(password), role]
  );
  if (!rows.length) throw bad('That user name is taken.');
  await audit(pool, by, 'user.create', { username: name, role });
  return rows[0];
}

module.exports = { createUser, ROLES };

// first user: EMR_PASSWORD keeps the password out of the command line and shell history
if (require.main === module) {
  const { createPool } = require('../db');
  const { migrate } = require('../migrate');
  const [username, role] = process.argv.slice(2);
  const pool = createPool();
  if (!pool) throw new Error('Set DATABASE_URL');
  migrate(pool)
    .then(() => createUser(pool, { username, role, password: process.env.EMR_PASSWORD }))
    .then((u) => console.log(`created ${u.username} (${u.role})`))
    .catch((err) => { console.error(err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
