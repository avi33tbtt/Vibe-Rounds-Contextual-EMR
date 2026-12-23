// The role editor, users, and emergency access to an area the role was denied.
// The editor only takes access away: it never adds to what a route allows a role.
const express = require('express');
const { bad, text } = require('../records/values');
const { audit } = require('../auth/audit');
const { createUser, ROLES } = require('../auth/users');
const { number } = require('../orders/state');
const { AREAS } = require('./areas');

const EDITABLE = ROLES.filter((r) => r !== 'admin');
const HOURS = 1;

// true when the role is denied the area and no emergency access is running
async function denied(db, user, area) {
  const { rows } = await db.query(
    `select exists (select 1 from emergency_access e where e.user_id = $3 and e.area = $2 and e.expires_at > now()) as open
     from role_deny where role = $1 and area = $2`,
    [user.role, area, user.id]
  );
  if (!rows.length) return { refused: false, emergency: false };
  return { refused: !rows[0].open, emergency: rows[0].open };
}

const deniedAreas = async (db, user) => (await db.query(
  `select d.area, max(e.expires_at) as "openUntil" from role_deny d
   left join emergency_access e on e.area = d.area and e.user_id = $2 and e.expires_at > now()
   where d.role = $1 group by d.area order by d.area`,
  [user.role, user.id]
)).rows;

// for any signed-in user
function emergencyRoutes(pool) {
  const router = express.Router();
  router.post('/', express.json({ limit: '2kb' }), async (req, res) => {
    const { area } = req.body || {};
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    if (reason.length < 10) throw bad('Say why, in at least 10 characters.');
    if (!(await deniedAreas(pool, req.user)).some((d) => d.area === area)) throw bad('Your role is not denied that area.');
    const { rows } = await pool.query(
      `insert into emergency_access (user_id, area, reason, expires_at)
       values ($1, $2, $3, now() + make_interval(hours => $4)) returning id, expires_at as "expiresAt"`,
      [req.user.id, area, reason, HOURS]
    );
    await audit(pool, req.user, 'emergency.open', { id: rows[0].id, area });
    res.status(201).json(rows[0]);
  });
  return router;
}

// for admins
function accessRoutes(pool) {
  const router = express.Router();
  router.use(express.json({ limit: '2kb' }));

  router.get('/', async (_req, res) => {
    res.json({
      roles: EDITABLE,
      areas: AREAS,
      denied: (await pool.query('select role, area from role_deny order by role, area')).rows,
      users: (await pool.query('select id, username, role, active, mfa_on as "mfaOn" from app_user order by username')).rows,
      emergencies: (await pool.query(
        `select e.id, u.username, e.area, e.reason, e.at, e.expires_at as "expiresAt",
           r.username as "reviewedBy", e.review_note as note
         from emergency_access e join app_user u on u.id = e.user_id left join app_user r on r.id = e.reviewed_by
         order by (e.reviewed_at is null) desc, e.id desc limit 100`
      )).rows
    });
  });

  router.post('/roles', async (req, res) => {
    const { role, area, allowed } = req.body || {};
    if (!EDITABLE.includes(role) || !AREAS.includes(area) || typeof allowed !== 'boolean') {
      throw bad('Choose a role, an area, and allowed or not.');
    }
    await pool.query(allowed
      ? 'delete from role_deny where role = $1 and area = $2'
      : 'insert into role_deny values ($1, $2) on conflict do nothing', [role, area]);
    await audit(pool, req.user, 'role.change', { role, area, allowed });
    res.json({ role, area, allowed });
  });

  router.post('/users', async (req, res) => {
    const user = await createUser(pool, req.body || {}, req.user);
    res.status(201).json({ user });
  });

  router.post('/users/:userId', async (req, res) => {
    const id = number(req.params.userId);
    const { role, active, resetMfa } = req.body || {};
    if (role !== undefined && !ROLES.includes(role)) throw bad(`A role is one of: ${ROLES.join(', ')}.`);
    if (active !== undefined && typeof active !== 'boolean') throw bad('Active is true or false.');
    if (id === req.user.id) throw bad('Another admin must change your own account.');
    const done = await pool.query(
      `update app_user set role = coalesce($2, role), active = coalesce($3, active),
         mfa_on = mfa_on and not $4, mfa_secret = case when $4 then null else mfa_secret end where id = $1`,
      [id, role ?? null, active ?? null, resetMfa === true]
    );
    if (!done.rowCount) throw bad('No such user.', 404);
    await pool.query('delete from session where user_id = $1', [id]);
    await audit(pool, req.user, 'user.change', { id, role, active, resetMfa });
    res.json({ id });
  });

  router.post('/emergencies/:emergencyId', async (req, res) => {
    const id = number(req.params.emergencyId);
    const note = text(req.body?.note, 'A review note', { max: 500, required: true });
    const done = await pool.query(
      `update emergency_access set reviewed_by = $2, reviewed_at = now(), review_note = $3
       where id = $1 and reviewed_at is null and user_id <> $2`,
      [id, req.user.id, note]
    );
    if (!done.rowCount) throw bad('Nothing to review: it is missing, already reviewed, or your own.', 409);
    await audit(pool, req.user, 'emergency.review', { id });
    res.json({ id });
  });

  return router;
}

module.exports = { accessRoutes, emergencyRoutes, denied, deniedAreas };
