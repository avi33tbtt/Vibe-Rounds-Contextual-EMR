// Starting text a doctor can drop into a visit. Every doctor sees them; only the writer or an admin removes one.
const express = require('express');
const { bad, text } = require('../records/values');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { TEXT, readText } = require('./text');

function templateRoutes(pool) {
  const router = express.Router();
  router.use(express.json({ limit: '40kb' }));

  router.get('/', requireUser(pool, 'doctor', 'admin'), async (_req, res) => {
    const { rows } = await pool.query(`select id, name, ${TEXT.join(', ')} from visit_template order by name`);
    res.json({ templates: rows });
  });

  router.post('/', requireUser(pool, 'doctor'), async (req, res) => {
    const name = text(req.body?.name, 'A name', { max: 100, required: true });
    const values = readText(req.body);
    if (!values.some(Boolean)) throw bad('A template needs some text.');
    const { rows } = await pool.query(
      `insert into visit_template (name, ${TEXT.join(', ')}, created_by) values ($1, $2, $3, $4, $5, $6) on conflict (name) do nothing returning id`,
      [name, ...values, req.user.id]
    );
    if (!rows.length) throw bad('A template with that name exists.', 409);
    await audit(pool, req.user, 'template.add', { id: rows[0].id });
    res.status(201).json(rows[0]);
  });

  router.post('/:id/remove', requireUser(pool, 'doctor', 'admin'), async (req, res) => {
    const id = /^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : 0;
    const { rowCount } = await pool.query('delete from visit_template where id = $1 and ($2 or created_by = $3)',
      [id, req.user.role === 'admin', req.user.id]);
    if (!rowCount) throw bad('No template of yours with that number.', 404);
    await audit(pool, req.user, 'template.remove', { id });
    res.json({ removed: id });
  });

  return router;
}

module.exports = { templateRoutes };
