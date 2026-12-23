// Sign-in with a session cookie, and role checks. Only the hash of a session token is stored.
const express = require('express');
const crypto = require('node:crypto');
const { checkPassword, hashPassword } = require('./password');
const { audit } = require('./audit');
const { open } = require('./crypt');
const { once } = require('./once');
const { matchStep } = require('./totp');
const { mfaRoutes } = require('./mfa');
const { MODULES, areaOf, moduleOff } = require('../admin/areas');

const COOKIE = 'emr_session';
const HOURS = 12;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const IDLE_MINUTES = 30;

const digest = (token) => crypto.createHash('sha256').update(token).digest('hex');
const readToken = (req) => new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`).exec(req.headers.cookie || '')?.[1];

// no role given means any signed-in user
function requireUser(pool, ...roles) {
  return async (req, res, next) => {
    const token = readToken(req);
    const user = token && (await pool.query(
      `update session s set last_seen = now() from app_user u
       where u.id = s.user_id and s.token_hash = $1 and s.expires_at > now()
         and s.last_seen > now() - make_interval(mins => $2) and u.active
       returning u.id, u.username, u.role, u.mfa_on as "mfaOn"`,
      [digest(token), IDLE_MINUTES]
    )).rows[0];
    if (!user) return res.status(401).json({ error: 'Sign in first.' });
    // when the install requires two steps, an account without them can only sign in, set them up and sign out
    if (process.env.EMR_REQUIRE_MFA === 'on' && !user.mfaOn && !req.originalUrl.startsWith('/api/auth/')) {
      return res.status(403).json({ error: 'Turn on two-step sign-in first.' });
    }
    const area = areaOf(req.originalUrl);
    if (MODULES.includes(area) && await moduleOff(pool, area)) return res.status(403).json({ error: 'This module is switched off.' });
    if (roles.length && !roles.includes(user.role)) {
      await audit(pool, user, 'access.denied', { method: req.method, path: req.originalUrl.split('?')[0] });
      return res.status(403).json({ error: 'Your role does not allow this.' });
    }
    if (area && user.role !== 'admin') {
      // loaded here because permissions uses the user code, which loads this folder
      const { denied } = require('../admin/permissions');
      const { refused, emergency } = await denied(pool, user, area);
      if (refused) {
        await audit(pool, user, 'access.denied', { method: req.method, path: req.originalUrl.split('?')[0], area });
        return res.status(403).json({ error: 'Your role does not allow this.', area });
      }
      if (emergency) await audit(pool, user, 'emergency.use', { area, method: req.method, path: req.originalUrl.split('?')[0] });
    }
    req.user = user;
    await once(pool, req, res, next);
  };
}

function authRoutes(pool, env = process.env) {
  const router = express.Router();
  // used for unknown names, so they take as long as a wrong password
  const dummy = hashPassword(crypto.randomBytes(16).toString('hex'));
  const cookie = { httpOnly: true, sameSite: 'strict', secure: env.EMR_SECURE_COOKIE === 'on', path: '/api' };

  router.post('/login', express.json({ limit: '2kb' }), async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 200) {
      return res.status(400).json({ error: 'Send a user name and password.' });
    }
    const name = username.trim().toLowerCase().slice(0, 40);
    const user = (await pool.query(
      'select id, username, role, active, password_hash, mfa_on, mfa_secret, mfa_step, locked_until > now() as locked from app_user where username = $1',
      [name]
    )).rows[0];
    const right = await checkPassword(password, user ? user.password_hash : await dummy);
    let step = 0;
    const usable = user && user.active && !user.locked && right;
    if (usable && user.mfa_on) {
      // asking for the code is not a failure; a wrong one counts like a wrong password
      if (!req.body.code) return res.status(401).json({ error: 'Enter the code from your authenticator app.', code: true });
      step = matchStep(open(user.mfa_secret, env), req.body.code, Number(user.mfa_step));
      // one winner when the same code arrives twice
      if (step && !(await pool.query('update app_user set mfa_step = $2 where id = $1 and mfa_step < $2', [user.id, step])).rowCount) step = 0;
    }
    if (!usable || (user.mfa_on && !step)) {
      if (user && !user.locked) {
        await pool.query(
          `update app_user set
             locked_until = case when failed_count + 1 >= $2 then now() + make_interval(mins => $3) else null end,
             failed_count = case when failed_count + 1 >= $2 then 0 else failed_count + 1 end
           where id = $1`,
          [user.id, MAX_FAILS, LOCK_MINUTES]
        );
      }
      await audit(pool, user || { username: name }, 'login.failed');
      // the same answer for every reason
      return res.status(401).json({ error: 'Sign-in failed.' });
    }
    const token = crypto.randomBytes(32).toString('base64url');
    await pool.query('update app_user set failed_count = 0, locked_until = null where id = $1', [user.id]);
    await pool.query('delete from session where expires_at <= now()');
    await pool.query('insert into session (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(hours => $3))', [digest(token), user.id, HOURS]);
    await audit(pool, user, 'login');
    res.cookie(COOKIE, token, { ...cookie, maxAge: HOURS * 3600 * 1000 });
    res.json({ user: { username: user.username, role: user.role } });
  });

  router.use('/mfa', requireUser(pool), mfaRoutes(pool, env));

  router.get('/me', requireUser(pool), async (req, res) => res.json({
    user: { username: req.user.username, role: req.user.role, mfaOn: req.user.mfaOn },
    off: (await pool.query('select module from module_off')).rows.map((r) => r.module),
    denied: await require('../admin/permissions').deniedAreas(pool, req.user)
  }));

  router.post('/logout', requireUser(pool), async (req, res) => {
    await pool.query('delete from session where token_hash = $1', [digest(readToken(req))]);
    await audit(pool, req.user, 'logout');
    res.clearCookie(COOKIE, cookie).status(204).end();
  });

  return router;
}

module.exports = { authRoutes, requireUser };
