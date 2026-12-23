// The lab's list of open orders, and the specimen steps.
const express = require('express');
const { text } = require('../records/values');
const { inTransaction } = require('../records/routes');
const { audit } = require('../auth/audit');
const { number, lockOrder, moveOrder } = require('./state');
const { resultRoutes } = require('./results');
const { RESULT } = require('./result-view');
const { rangeFor } = require('./ranges');

// step -> the states it starts from and the state it leads to
const STEPS = {
  collect: { from: ['ordered'], to: 'collected', needs: 'Specimen' },
  receive: { from: ['collected'], to: 'received' },
  reject: { from: ['collected', 'received'], to: 'ordered', needs: 'A reason' }
};

function worklistRoutes(pool) {
  const router = express.Router();
  router.use(express.json({ limit: '4kb' }));

  router.get('/worklist', async (req, res) => {
    const { rows } = await pool.query(
      `select o.id, o.patient_id as "patientId", p.mrn, p.name, o.display, o.priority, o.note, o.status, o.ordered_at as "orderedAt", ${RESULT}
       from clinical_order o join patient_identity p on p.patient_id = o.patient_id
       where o.category = 'lab' and o.status in ('ordered', 'collected', 'received', 'resulted')
       order by (o.priority = 'urgent') desc, o.id limit 500`
    );
    await audit(pool, req.user, 'lab.worklist');
    res.json({ orders: rows.map((o) => ({ ...o, unit: rangeFor(o.system, o.code)?.unit || '' })) });
  });

  // ahead of the specimen steps, which pass on any name they do not know
  resultRoutes(router, pool);

  router.post('/:orderId/:step', async (req, res, next) => {
    if (!Object.hasOwn(STEPS, req.params.step)) return next();
    const step = STEPS[req.params.step];
    const detail = text(req.body?.detail, step.needs || 'Detail', { max: 500, required: Boolean(step.needs) });
    await inTransaction(pool, async (client) => {
      const order = await lockOrder(client, req.params.orderId, 'lab');
      await moveOrder(client, req.user, order, step.from, step.to, detail);
    });
    res.json({ id: number(req.params.orderId), status: step.to });
  });

  return router;
}

module.exports = { worklistRoutes };
