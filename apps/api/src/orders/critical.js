// Critical values wait here until a doctor, named in the record, says what was done.
const express = require('express');
const { bad, text } = require('../records/values');
const { audit } = require('../auth/audit');
const { requireUser } = require('../auth/routes');
const { number } = require('./state');

function criticalRoutes(pool) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `select a.id, a.opened_at as "openedAt", o.patient_id as "patientId", p.mrn, p.name, o.display, b.username as "orderedBy",
         coalesce(r.value::text, r.value_text) as value, r.unit, r.flag,
         case when r.rejected_at is not null then 'sent back' when r.verified_at is not null then 'verified' else 'unverified' end as state
       from critical_alert a join order_result r on r.id = a.result_id join clinical_order o on o.id = r.order_id
         join patient_identity p on p.patient_id = o.patient_id join app_user b on b.id = o.ordered_by
       where a.acknowledged_at is null order by a.id`
    );
    await audit(pool, req.user, 'critical.list');
    res.json({ alerts: rows });
  });

  router.post('/:alertId/acknowledge', requireUser(pool, 'doctor'), express.json({ limit: '4kb' }), async (req, res) => {
    const action = text(req.body?.action, 'What was done', { max: 500, required: true });
    const id = number(req.params.alertId);
    const { rowCount } = await pool.query(
      'update critical_alert set acknowledged_by = $2, acknowledged_at = now(), action_taken = $3 where id = $1 and acknowledged_at is null',
      [id, req.user.id, action]
    );
    if (!rowCount) throw bad('No such open alert.', 404);
    await audit(pool, req.user, 'critical.acknowledge', { id });
    res.json({ acknowledged: id, by: req.user.username });
  });

  return router;
}

module.exports = { criticalRoutes };
