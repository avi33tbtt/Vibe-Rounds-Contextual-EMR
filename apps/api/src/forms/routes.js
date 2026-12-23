const express = require('express');
const { importForm, COLUMNS } = require('./import');
const { requireUser } = require('../auth/routes');
const { bad } = require('../records/values');
const { syncForms, refreshIndex, notInstalled, installCached } = require('./marketplace');

async function findForm(db, formId, version) {
  const { rows } = await db.query('select id, body from form_definition where form_id = $1 and version = $2', [String(formId), String(version)]);
  if (!rows.length) throw bad('No such form.', 404);
  return rows[0];
}

function formRoutes(pool, env = process.env) {
  const router = express.Router();

  router.get('/', async (_req, res) => {
    const { rows } = await pool.query(`select ${COLUMNS} from form_definition order by form_id, id desc`);
    res.json({ forms: rows });
  });

  router.get('/:formId/:version', async (req, res) => {
    const form = await findForm(pool, req.params.formId, req.params.version);
    res.json({ form: JSON.parse(form.body) });
  });

  // the file travels as a string, so the checksum is taken over exactly what was sent
  router.post('/', requireUser(pool, 'admin'), express.json({ limit: '600kb' }), async (req, res) => {
    const { text, checksum } = req.body || {};
    if (typeof text !== 'string' || !text || text.length > 500000) throw bad('Send the form file, up to 500 kB.');
    const result = await importForm(pool, text, { checksum, user: req.user });
    res.status(result.added ? 201 : 200).json(result);
  });

  router.post('/sync', requireUser(pool, 'admin'), async (req, res) => {
    res.json(await syncForms(pool, { user: req.user, env }));
  });

  // looks at the Marketplace without installing anything
  router.post('/index', requireUser(pool, 'admin'), async (req, res) => {
    const { refused } = await refreshIndex(pool, { env });
    res.json({ available: await notInstalled(pool), refused });
  });

  router.post('/install', requireUser(pool, 'admin'), express.json({ limit: '2kb' }), async (req, res) => {
    const { formId, version } = req.body || {};
    res.json(await installCached(pool, { formId, version, user: req.user }));
  });

  return router;
}

module.exports = { formRoutes, findForm };
