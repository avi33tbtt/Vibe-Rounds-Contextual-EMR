const express = require('express');
const { searchConcepts } = require('./concepts');
const { terminologyRoutes } = require('./terminology/routes');
const { searchOnline } = require('./terminology/online');

function createApp({ pool, env = process.env } = {}) {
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

  // separate from the local search, so entry never waits for an outside server
  app.get('/api/concepts/online', async (req, res) => {
    const { q, system } = req.query;
    if ([q, system].some((v) => v !== undefined && typeof v !== 'string')) {
      return res.status(400).json({ error: 'each parameter may be given once' });
    }
    res.json(await searchOnline({ q, system }, { env }));
  });

  if (pool) app.use('/api/terminology', terminologyRoutes(pool, env));

  // never send database details to the client
  app.use((err, req, res, _next) => {
    // 4xx messages are written by us and are safe to show
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error(err.message);
    res.status(500).json({ error: 'server error' });
  });

  return app;
}

module.exports = { createApp };
