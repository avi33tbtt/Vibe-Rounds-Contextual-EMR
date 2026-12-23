const express = require('express');
const { bad } = require('../records/values');
const { audit } = require('../auth/audit');
const { inTransaction } = require('../records/routes');
const { importPatients } = require('./import-patients');
const { fullExport } = require('./full-export');

function dataRoutes(pool) {
  const router = express.Router();

  router.post('/patients', express.json({ limit: '1mb' }), async (req, res) => {
    const write = req.body?.write;
    if (typeof write !== 'boolean') throw bad('Say whether to write, or only check.');
    const result = await inTransaction(pool, async (client) => {
      const done = await importPatients(client, req.body.csv, write);
      if (done.written) await audit(client, req.user, 'patient.import', { patients: done.written });
      return done;
    });
    res.json(result);
  });

  router.post('/export', async (req, res) => {
    // written to the log before any data leaves
    await audit(pool, req.user, 'export.full');
    const client = await pool.connect();
    try {
      const lines = [];
      await fullExport(client, (line) => lines.push(line));
      res.attachment(`emr-full-${new Date().toISOString().slice(0, 10)}.ndjson`);
      res.send(lines.join(''));
    } finally {
      client.release();
    }
  });

  return router;
}

module.exports = { dataRoutes };
