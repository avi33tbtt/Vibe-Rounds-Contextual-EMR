// One patient's orders, made from a visit.
const express = require('express');
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { concept } = require('../records/coding');
const { findVisit } = require('../visits/routes');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { catalogue, CATEGORY } = require('./catalogue');
const { number, logState, lockOrder, moveOrder } = require('./state');
const { RESULT } = require('./result-view');
const { imagingRoutes } = require('./imaging');

const ORDER = `o.id, o.encounter_id as "visitId", o.category, ${RESULT}, o.display, o.priority, o.note, o.status,
  u.username as "orderedBy", o.ordered_at as "orderedAt",
  (select json_agg(json_build_object('status', e.status, 'detail', e.detail, 'by', w.username, 'at', e.at) order by e.id)
     from order_event e join app_user w on w.id = e.user_id where e.order_id = o.id) as history`;

async function patientOrders(db, patientId) {
  const { rows } = await db.query(
    `select ${ORDER} from clinical_order o join app_user u on u.id = o.ordered_by where o.patient_id = $1 order by o.id desc limit 200`, [patientId]
  );
  return rows;
}

function orderRoutes(pool) {
  const router = express.Router({ mergeParams: true });
  const small = express.json({ limit: '10kb' });
  const doctor = requireUser(pool, 'doctor');

  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    await audit(pool, req.user, 'order.list', { patient: patient.id });
    res.json({ orders: await patientOrders(pool, patient.id) });
  });

  router.get('/catalogue', async (req, res) => {
    const { category, q } = req.query;
    if (!Object.hasOwn(CATEGORY, category) || (q !== undefined && typeof q !== 'string')) throw bad('Choose lab or imaging.');
    res.json({ tests: await catalogue(pool, category, q) });
  });

  router.post('/', doctor, small, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { visitId, category, priority = 'routine' } = req.body || {};
    if (!Object.hasOwn(CATEGORY, category)) throw bad('Choose lab or imaging.');
    if (!['routine', 'urgent'].includes(priority)) throw bad('Priority is routine or urgent.');
    const note = text(req.body.note, 'Note', { max: 500 });
    const id = await inTransaction(pool, async (client) => {
      const visit = await findVisit(client, patient.id, visitId);
      const picked = await concept(client, req.body.concept, 'Test');
      if (picked.code) {
        const fits = await client.query('select 1 from concept where system = $1 and code = $2 and category = $3 and active',
          [picked.system, picked.code, CATEGORY[category]]);
        if (!fits.rowCount) throw bad(`That code is not a ${category} test.`);
      }
      const { rows } = await client.query(
        `insert into clinical_order (patient_id, encounter_id, category, system, code, display, priority, note, ordered_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [patient.id, visit.id, category, picked.system, picked.code, picked.json.text, priority, note, req.user.id]
      );
      await logState(client, req.user, rows[0].id, 'ordered');
      return rows[0].id;
    });
    res.status(201).json({ id });
  });

  router.post('/:orderId/cancel', doctor, small, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    await inTransaction(pool, async (client) => {
      const order = await lockOrder(client, number(req.params.orderId));
      if (order.patient_id !== patient.id) throw bad('No such order.', 404);
      await moveOrder(client, req.user, order, ['ordered', 'collected', 'received'], 'cancelled', reason);
    });
    res.json({ cancelled: number(req.params.orderId) });
  });

  imagingRoutes(router, pool);

  return router;
}

module.exports = { orderRoutes, patientOrders };
