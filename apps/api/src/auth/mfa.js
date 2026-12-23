// A user turns on two-step sign-in for their own account: get a secret, then prove the app has it.
const express = require('express');
const { bad } = require('../records/values');
const { audit } = require('./audit');
const { seal, open } = require('./crypt');
const { newSecret, matchStep } = require('./totp');

function mfaRoutes(pool, env) {
  const router = express.Router();
  router.use(express.json({ limit: '2kb' }));

  router.post('/setup', async (req, res) => {
    const secret = newSecret();
    const done = await pool.query('update app_user set mfa_secret = $2 where id = $1 and not mfa_on', [req.user.id, seal(secret, env)]);
    if (!done.rowCount) throw bad('Two-step sign-in is already on.', 409);
    res.json({ secret, uri: `otpauth://totp/EMR:${req.user.username}?secret=${secret}&issuer=EMR` });
  });

  router.post('/enable', async (req, res) => {
    const row = (await pool.query('select mfa_secret from app_user where id = $1 and not mfa_on', [req.user.id])).rows[0];
    if (!row?.mfa_secret) throw bad('Start the setup first.', 409);
    const step = matchStep(open(row.mfa_secret, env), req.body?.code);
    if (!step) throw bad('That code is not right.');
    await pool.query('update app_user set mfa_on = true, mfa_step = $2 where id = $1', [req.user.id, step]);
    await audit(pool, req.user, 'mfa.on');
    res.json({ on: true });
  });

  return router;
}

module.exports = { mfaRoutes };
