// Imaging reports, attached to their order. A report is a draft until verified.
const express = require('express');
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { requireUser } = require('../auth/routes');
const { number, lockOrder, moveOrder, logState } = require('./state');

function imagingRoutes(router, pool) {
  const doctor = requireUser(pool, 'doctor');

  // the order must belong to the patient in the path
  async function own(db, req) {
    const patient = await findPatient(pool, req.params.id);
    const order = await lockOrder(db, req.params.orderId, 'imaging');
    if (order.patient_id !== patient.id) throw bad('No such order.', 404);
    return order;
  }

  router.post('/:orderId/report', doctor, express.json({ limit: '40kb' }), async (req, res) => {
    const report = text(req.body?.report, 'A report', { max: 10000, required: true });
    const file = req.body.attachmentId ? number(String(req.body.attachmentId)) : null;
    await inTransaction(pool, async (client) => {
      const order = await own(client, req);
      if (file !== null) {
        const found = await client.query('select 1 from attachment where id = $1 and patient_id = $2 and removed_at is null', [file, order.patient_id]);
        if (!found.rowCount) throw bad('No such file for this patient.', 404);
      }
      // writing again before verification corrects the draft
      if (order.status === 'resulted') {
        await client.query('update imaging_report set replaced_at = now() where order_id = $1 and replaced_at is null', [order.id]);
        await logState(client, req.user, order.id, 'resulted', 'report rewritten');
      } else await moveOrder(client, req.user, order, ['ordered'], 'resulted', null);
      await client.query('insert into imaging_report (order_id, report, attachment_id, written_by) values ($1, $2, $3, $4)',
        [order.id, report, file, req.user.id]);
    });
    res.status(201).json({ final: false });
  });

  router.post('/:orderId/verify-report', doctor, async (req, res) => {
    await inTransaction(pool, async (client) => {
      const order = await own(client, req);
      await moveOrder(client, req.user, order, ['resulted'], 'verified', null);
      await client.query('update imaging_report set verified_by = $2, verified_at = now() where order_id = $1 and replaced_at is null',
        [order.id, req.user.id]);
    });
    res.json({ final: true });
  });
}

module.exports = { imagingRoutes };
