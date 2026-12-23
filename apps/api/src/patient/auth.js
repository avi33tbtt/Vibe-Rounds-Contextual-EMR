// Patient accounts: a one-time invite from the clinic, then a bearer token. A staff session is no use here and the reverse.
const express = require('express');
const crypto = require('node:crypto');
const { hashPassword, checkPassword } = require('../auth/password');
const { audit } = require('../auth/audit');
const { findPatient } = require('../records/patients');
const { bad } = require('../records/values');

const INVITE_DAYS = 7;
const HOURS = 12;
const digest = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
const who = (patientId) => ({ username: `patient:${patientId}` });

// staff side: a new invite cancels any unused one
function inviteRoutes(pool) {
  const router = express.Router({ mergeParams: true });
  router.post('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const code = newToken();
    await pool.query('delete from patient_invite where patient_id = $1 and used_at is null', [patient.id]);
    const { rows } = await pool.query(
      `insert into patient_invite (token_hash, patient_id, expires_at, created_by) values ($1, $2, now() + make_interval(days => $3), $4)
       returning expires_at as "expiresAt"`, [digest(code), patient.id, INVITE_DAYS, req.user.id]
    );
    await audit(pool, req.user, 'patient.invite', { patient: patient.id });
    res.status(201).json({ code, expiresAt: rows[0].expiresAt });
  });
  return router;
}

async function startSession(pool, patientId) {
  const token = newToken();
  await pool.query('delete from patient_session where expires_at <= now()');
  await pool.query('insert into patient_session values ($1, $2, now() + make_interval(hours => $3))', [digest(token), patientId, HOURS]);
  return { token, expiresInSeconds: HOURS * 3600 };
}

const credentials = (body) => {
  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw bad('A user name is 3 to 40 letters, digits, dot, dash or underscore.');
  if (password.length < 10 || password.length > 200) throw bad('A password has 10 to 200 characters.');
  return { username, password };
};

// spends the invite and makes the account, or neither; a later invite for the same patient resets the sign-in
async function join(pool, body) {
  const { username, password } = credentials(body);
  const hash = await hashPassword(password);
  const client = await pool.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query(
      'update patient_invite set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() returning patient_id',
      [digest(String(body.code || ''))]
    );
    if (!rows.length) throw bad('That invite is not valid. Ask the clinic for a new one.', 401);
    const patientId = rows[0].patient_id;
    await client.query('delete from patient_session where patient_id = $1', [patientId]);
    await client.query(
      `insert into patient_account (patient_id, username, password_hash) values ($1, $2, $3)
       on conflict (patient_id) do update set username = $2, password_hash = $3, failed_count = 0, locked_until = null`,
      [patientId, username, hash]
    );
    await audit(client, who(patientId), 'patient.join', { patient: patientId });
    await client.query('commit');
    return patientId;
  } catch (err) {
    await client.query('rollback');
    if (err.code === '23505') throw bad('That user name is taken.', 409);
    throw err;
  } finally {
    client.release();
  }
}

function patientAuthRoutes(pool) {
  const router = express.Router();
  const body = express.json({ limit: '2kb' });
  const dummy = hashPassword(crypto.randomBytes(16).toString('hex'));

  router.post('/join', body, async (req, res) => {
    res.status(201).json(await startSession(pool, await join(pool, req.body)));
  });

  router.post('/login', body, async (req, res) => {
    const { username, password } = credentials(req.body);
    const account = (await pool.query(
      `select a.patient_id, a.password_hash, a.locked_until > now() as locked from patient_account a
       join patient_identity i on i.patient_id = a.patient_id and i.merged_into is null where a.username = $1`, [username]
    )).rows[0];
    const right = await checkPassword(password, account ? account.password_hash : await dummy);
    if (!account || account.locked || !right) {
      if (account && !account.locked) {
        await pool.query(
          `update patient_account set locked_until = case when failed_count + 1 >= 5 then now() + interval '15 minutes' end,
             failed_count = case when failed_count + 1 >= 5 then 0 else failed_count + 1 end where patient_id = $1`,
          [account.patient_id]
        );
        await audit(pool, who(account.patient_id), 'patient.login.failed');
      }
      throw bad('Sign-in failed.', 401);
    }
    await pool.query('update patient_account set failed_count = 0, locked_until = null where patient_id = $1', [account.patient_id]);
    await audit(pool, who(account.patient_id), 'patient.login');
    res.json(await startSession(pool, account.patient_id));
  });

  return router;
}

// sets req.patientId from the token and from nothing else
function requirePatient(pool) {
  return async (req, res, next) => {
    const token = /^Bearer ([A-Za-z0-9_-]+)$/.exec(req.headers.authorization || '')?.[1];
    const session = token && (await pool.query(
      `select s.patient_id from patient_session s join patient_identity i on i.patient_id = s.patient_id
       where s.token_hash = $1 and s.expires_at > now() and i.merged_into is null`, [digest(token)]
    )).rows[0];
    if (!session) return res.status(401).json({ error: 'Sign in first.' });
    req.patientId = session.patient_id;
    next();
  };
}

module.exports = { inviteRoutes, patientAuthRoutes, requirePatient, who };
