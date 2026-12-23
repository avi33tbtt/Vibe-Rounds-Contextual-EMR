// Wards and beds. An administrator sets them up; clinical staff read them.
const express = require('express');
const { bad, text } = require('../records/values');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');

function wardRoutes(pool) {
  const router = express.Router();
  const admin = [requireUser(pool, 'admin'), express.json({ limit: '2kb' })];

  router.get('/', async (_req, res) => {
    const { rows } = await pool.query(
      `select w.id, w.name, coalesce(json_agg(json_build_object('id', b.id, 'label', b.label,
           'occupied', exists (select 1 from admission a where a.bed_id = b.id and a.discharged_at is null)) order by b.id)
         filter (where b.id is not null), '[]') as beds
       from ward w left join bed b on b.ward_id = w.id group by w.id order by w.name`
    );
    res.json({ wards: rows });
  });

  const add = async (req, res, sql, values, action) => {
    const { rows } = await pool.query(`${sql} on conflict do nothing returning id`, values);
    if (!rows.length) throw bad('That name is already used.', 409);
    await audit(pool, req.user, action, { id: rows[0].id });
    res.status(201).json({ id: rows[0].id });
  };

  router.post('/', admin, async (req, res) => {
    const name = text(req.body?.name, 'A ward name', { max: 80, required: true });
    await add(req, res, 'insert into ward (name) values ($1)', [name], 'ward.add');
  });

  router.post('/:wardId/beds', admin, async (req, res) => {
    const label = text(req.body?.label, 'A bed label', { max: 40, required: true });
    const ward = (await pool.query('select id from ward where id = $1', [number(req.params.wardId)])).rows[0];
    if (!ward) throw bad('No such ward.', 404);
    await add(req, res, 'insert into bed (ward_id, label) values ($1, $2)', [ward.id, label], 'bed.add');
  });

  return router;
}

module.exports = { wardRoutes };
