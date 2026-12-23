const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { searchConcepts } = require('./concepts');
const { terminologyRoutes } = require('./terminology/routes');
const { searchOnline } = require('./terminology/online');
const { patientRoutes } = require('./records/patients');
const { mergeRoutes } = require('./records/merge');
const { appointmentRoutes } = require('./front/appointments');
const { visitRoutes } = require('./visits/routes');
const { attachmentRoutes } = require('./documents/attachments');
const { letterRoutes } = require('./documents/letters');
const { prescriptionRoutes } = require('./prescribing/routes');
const { templateRoutes } = require('./visits/templates');
const { queueRoutes } = require('./front/queue');
const { formRoutes } = require('./forms/routes');
const { responseRoutes } = require('./forms/responses');
const { trendRoutes } = require('./forms/trends');
const { exportRoutes } = require('./export/routes');
const { offerRoutes } = require('./forms/offers');
const { recentRoutes } = require('./forms/recent');
const { inviteRoutes, patientAuthRoutes } = require('./patient/auth');
const { assignmentRoutes } = require('./patient/assignments');
const { patientDataRoutes } = require('./patient/data');
const { reportedRoutes } = require('./patient/entries');
const { recordRoutes } = require('./records/routes');
const { orderRoutes } = require('./orders/routes');
const { worklistRoutes } = require('./orders/worklist');
const { criticalRoutes } = require('./orders/critical');
const { wardRoutes } = require('./inpatient/wards');
const { inpatientRoutes } = require('./inpatient/routes');
const { billingRoutes } = require('./billing/charges');
const { pharmacyRoutes } = require('./pharmacy/routes');
const { facilityRoutes } = require('./admin/facility');
const { accessRoutes, emergencyRoutes } = require('./admin/permissions');
const { reportRoutes } = require('./admin/reports');
const { dataRoutes } = require('./admin/data');
const { alert, scrub } = require('./ops/alerts');
const { moduleOff } = require('./admin/areas');
const { authRoutes, requireUser } = require('./auth/routes');

function createApp({ pool, env = process.env } = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', async (req, res) => {
    let db = 'not configured';
    if (pool) db = await pool.query('select 1').then(() => 'up', () => 'down');
    // a monitor only needs the status code
    res.status(db === 'down' ? 503 : 200).json({ status: db === 'down' ? 'failing' : 'ok', db });
  });

  // everything below needs a signed-in user; without a database there are no users
  if (pool) {
    app.use('/api/auth', authRoutes(pool, env));
    app.use('/api/concepts', requireUser(pool));
    app.use('/api/terminology', requireUser(pool, 'admin'), terminologyRoutes(pool, env));
    app.use('/api/facility', requireUser(pool, 'admin'), facilityRoutes(pool, env));
    app.use('/api/access', requireUser(pool, 'admin'), accessRoutes(pool));
    app.use('/api/emergency', requireUser(pool), emergencyRoutes(pool));
    app.use('/api/reports', requireUser(pool, 'admin', 'doctor'), reportRoutes(pool));
    app.use('/api/data', requireUser(pool, 'admin'), dataRoutes(pool));
    app.use('/api/patient', async (_req, res, next) => (await moduleOff(pool, 'patient-app')
      ? res.status(403).json({ error: 'This module is switched off.' }) : next()));
    app.use('/api/patient', patientAuthRoutes(pool));
    app.use('/api/patient', patientDataRoutes(pool));
    app.use('/api/patients/:id/invite', requireUser(pool, 'doctor', 'nurse'), inviteRoutes(pool));
    app.use('/api/patients/:id/assignments', requireUser(pool, 'doctor', 'nurse'), assignmentRoutes(pool));
    app.use('/api/patients/:id/reported', requireUser(pool, 'doctor', 'nurse'), reportedRoutes(pool));
    app.use('/api/patients/:id/records', requireUser(pool), recordRoutes(pool));
    app.use('/api/patients/:id/visits', requireUser(pool, 'doctor', 'nurse'), visitRoutes(pool));
    app.use('/api/patients/:id/prescriptions', requireUser(pool, 'doctor', 'nurse'), prescriptionRoutes(pool, env));
    app.use('/api/patients/:id/attachments', requireUser(pool, 'doctor', 'nurse'), attachmentRoutes(pool));
    app.use('/api/patients/:id/letters', requireUser(pool, 'doctor', 'nurse'), letterRoutes(pool, env));
    app.use('/api/patients/:id/orders', requireUser(pool, 'doctor', 'nurse'), orderRoutes(pool));
    app.use('/api/patients/:id/responses', requireUser(pool, 'doctor', 'nurse'), responseRoutes(pool));
    app.use('/api/patients/:id/offers', requireUser(pool, 'doctor', 'nurse'), offerRoutes(pool));
    app.use('/api/patients/:id/recent', requireUser(pool, 'doctor', 'nurse'), recentRoutes(pool));
    app.use('/api/patients/:id/trends', requireUser(pool, 'doctor', 'nurse'), trendRoutes(pool));
    app.use('/api/lab', requireUser(pool, 'doctor', 'nurse'), worklistRoutes(pool));
    app.use('/api/critical', requireUser(pool, 'doctor', 'nurse'), criticalRoutes(pool));
    app.use('/api/wards', requireUser(pool, 'admin', 'doctor', 'nurse'), wardRoutes(pool));
    app.use('/api/inpatient', requireUser(pool, 'doctor', 'nurse'), inpatientRoutes(pool, env));
    app.use('/api/billing', requireUser(pool, 'admin', 'frontdesk'), billingRoutes(pool, env));
    app.use('/api/pharmacy', requireUser(pool, 'admin', 'nurse'), pharmacyRoutes(pool, env));
    app.use('/api/merges', requireUser(pool, 'admin', 'doctor'), mergeRoutes(pool));
    app.use('/api/appointments', requireUser(pool), appointmentRoutes(pool));
    app.use('/api/visit-templates', requireUser(pool), templateRoutes(pool));
    app.use('/api/queue', requireUser(pool), queueRoutes(pool));
    app.use('/api/exports', requireUser(pool, 'admin', 'doctor'), exportRoutes(pool));
    app.use('/api/forms', requireUser(pool), formRoutes(pool, env));
    app.use('/api/patients', requireUser(pool), patientRoutes(pool, env));
  } else {
    app.use(['/api/auth', '/api/concepts', '/api/terminology', '/api/patients', '/api/forms', '/api/merges', '/api/appointments', '/api/queue', '/api/visit-templates', '/api/exports', '/api/patient', '/api/lab', '/api/critical', '/api/wards', '/api/inpatient', '/api/billing', '/api/pharmacy', '/api/facility', '/api/access', '/api/emergency', '/api/reports', '/api/data'], (_req, res) => {
      res.status(503).json({ error: 'database not configured' });
    });
  }

  app.get('/api/concepts', async (req, res) => {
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

  // a deployed install serves the built screens too; in development Vite does that
  const web = env.EMR_WEB_DIR && path.resolve(env.EMR_WEB_DIR);
  if (web) {
    if (!fs.existsSync(path.join(web, 'index.html'))) throw new Error('EMR_WEB_DIR has no index.html. Build the web app first.');
    app.use(express.static(web));
  }

  // never send database details to the client
  app.use((err, req, res, _next) => {
    // 4xx messages are written by us and are safe to show
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error(err.message);
    alert('server.error', { method: req.method, path: scrub(req.originalUrl), code: err.code }, env);
    res.status(500).json({ error: 'server error' });
  });

  return app;
}

module.exports = { createApp };
