const express = require('express');
const { searchConcepts } = require('./concepts');

function createApp({ pool } = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', async (req, res) => {
    let db = 'not configured';
    if (pool) db = await pool.query('select 1').then(() => 'up', () => 'down');
    res.json({ status: 'ok', db });
  });

  app.get('/api/concepts', async (req, res) => {
    if (!pool) return res.status(503).json({ error: 'database not configured' });
    const { q, system, category, limit } = req.query;
    if ([q, system, category, limit].some((v) => v !== undefined && typeof v !== 'string')) {
      return res.status(400).json({ error: 'each parameter may be given once' });
    }
    res.json({ concepts: await searchConcepts(pool, { q, system, category, limit }) });
  });

  // never send database details to the client
  app.use((err, req, res, _next) => {
    console.error(err.message);
    res.status(500).json({ error: 'server error' });
  });

  return app;
}

module.exports = { createApp };
