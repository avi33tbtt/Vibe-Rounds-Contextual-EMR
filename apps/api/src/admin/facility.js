// Set up a facility from the screen: its name, departments and which modules it uses.
const express = require('express');
const { bad, text } = require('../records/values');
const { audit } = require('../auth/audit');
const { MODULES, facilityName } = require('./areas');
const { number } = require('../orders/state');

function facilityRoutes(pool, env) {
  const router = express.Router();
  router.use(express.json({ limit: '2kb' }));

  router.get('/', async (_req, res) => {
    const off = (await pool.query('select module from module_off')).rows.map((r) => r.module);
    res.json({
      name: await facilityName(pool, env),
      modules: MODULES.map((name) => ({ name, on: !off.includes(name) })),
      departments: (await pool.query('select id, name, active from department order by name')).rows
    });
  });

  router.post('/', async (req, res) => {
    const name = text(req.body?.name, 'A facility name', { max: 200, required: true });
    await pool.query('insert into facility (name) values ($1) on conflict (id) do update set name = excluded.name', [name]);
    await audit(pool, req.user, 'facility.name', { name });
    res.json({ name });
  });

  router.post('/modules', async (req, res) => {
    const { module, on } = req.body || {};
    if (!MODULES.includes(module) || typeof on !== 'boolean') throw bad('Choose a module, and on or off.');
    await pool.query(on ? 'delete from module_off where module = $1' : 'insert into module_off values ($1) on conflict do nothing', [module]);
    await audit(pool, req.user, 'facility.module', { module, on });
    res.json({ module, on });
  });

  router.post('/departments', async (req, res) => {
    const name = text(req.body?.name, 'A department name', { max: 100, required: true });
    const { rows } = await pool.query('insert into department (name) values ($1) on conflict (name) do nothing returning id', [name]);
    if (!rows.length) throw bad('That department exists.', 409);
    await audit(pool, req.user, 'department.add', { id: rows[0].id });
    res.status(201).json({ id: rows[0].id });
  });

  router.post('/departments/:departmentId', async (req, res) => {
    if (typeof req.body?.active !== 'boolean') throw bad('Say whether the department is active.');
    const done = await pool.query('update department set active = $2 where id = $1', [number(req.params.departmentId), req.body.active]);
    if (!done.rowCount) throw bad('No such department.', 404);
    await audit(pool, req.user, 'department.change', { id: req.params.departmentId, active: req.body.active });
    res.json({ active: req.body.active });
  });

  return router;
}

module.exports = { facilityRoutes };
