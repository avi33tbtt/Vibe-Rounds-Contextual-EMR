// Discharge: what is still open is listed first, then the summary is written once.
const express = require('express');
const { facilityName } = require('../admin/areas');
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');
const { current } = require('./admissions');
const { stopOrder } = require('./medicines');

const CHECKLIST = {
  medicines: 'Medicines to take home explained',
  followUp: 'Follow-up arranged or not needed',
  documents: 'Reports and documents given'
};
const PARTS = [['diagnosis', 'Diagnosis', true], ['course', 'Course in hospital', true], ['treatment', 'Medicines and treatment at home', true],
  ['followUp', 'Follow-up', true], ['advice', 'Advice', false]];

// everything of this patient still waiting, not only what was ordered during the stay
async function openItems(db, admission) {
  const orders = (await db.query(
    "select id, display, status from clinical_order where patient_id = $1 and status not in ('verified', 'cancelled') order by id",
    [admission.patient_id]
  )).rows;
  const criticals = (await db.query(
    `select a.id, o.display from critical_alert a join order_result r on r.id = a.result_id join clinical_order o on o.id = r.order_id
     where o.patient_id = $1 and a.acknowledged_at is null order by a.id`, [admission.patient_id]
  )).rows;
  return { orders, criticals };
}

function dischargeRoutes(router, pool, env = process.env) {
  const doctor = requireUser(pool, 'doctor');

  router.get('/:admissionId/discharge', async (req, res) => {
    const id = number(req.params.admissionId);
    const admission = (await pool.query('select * from admission where id = $1', [id])).rows[0];
    if (!admission) throw bad('No such admission.', 404);
    await audit(pool, req.user, 'discharge.read', { id });
    res.json({ open: await openItems(pool, admission), checklist: CHECKLIST, parts: PARTS, summary: admission.summary });
  });

  router.post('/:admissionId/discharge', doctor, express.json({ limit: '40kb' }), async (req, res) => {
    const summary = Object.fromEntries(PARTS.map(([key, label, required]) =>
      [key, text(req.body?.summary?.[key], label, { max: 5000, required })]));
    const unticked = Object.keys(CHECKLIST).filter((key) => req.body?.checklist?.[key] !== true);
    if (unticked.length) throw bad(`Tick every item: ${unticked.map((k) => CHECKLIST[k]).join('; ')}.`);
    await inTransaction(pool, async (client) => {
      const admission = await current(client, req.params.admissionId);
      const open = await openItems(client, admission);
      // the doctor must have seen exactly what is open now
      const seen = JSON.stringify([req.body.seenOrders, req.body.seenCriticals]);
      if (seen !== JSON.stringify([open.orders.map((o) => o.id), open.criticals.map((c) => c.id)])) {
        throw bad('Open orders or results have changed. Check the list again.', 409);
      }
      const running = (await client.query('select * from med_order where admission_id = $1 and stopped_at is null', [admission.id])).rows;
      for (const order of running) await stopOrder(client, req.user, order, 'discharged');
      const end = new Date().toISOString();
      await client.query(
        `update encounter set end_date = $2, imported_at = now(), json_content = jsonb_set(
           jsonb_set(json_content, '{status}', '"finished"'), '{period,end}', to_jsonb($3::text)) where fhir_resource_id = $1`,
        [admission.encounter_id, end, end]
      );
      await client.query('update admission set discharged_by = $2, discharged_at = now(), summary = $3 where id = $1',
        [admission.id, req.user.id, { ...summary, openAtDischarge: open }]);
      await audit(client, req.user, 'admission.discharge', { id: admission.id });
    });
    res.json({ discharged: number(req.params.admissionId) });
  });

  // what goes on paper, from the stored summary
  router.get('/:admissionId/summary', async (req, res) => {
    const id = number(req.params.admissionId);
    const admission = (await pool.query(
      `select a.*, u.username as "dischargedBy" from admission a join app_user u on u.id = a.discharged_by where a.id = $1`, [id]
    )).rows[0];
    if (!admission) throw bad('No discharge summary.', 404);
    const { mrn, name, gender, birthDate } = await findPatient(pool, admission.patient_id);
    await audit(pool, req.user, 'discharge.print', { id });
    res.json({
      facility: await facilityName(pool, env), patient: { mrn, name, gender, birthDate }, parts: PARTS,
      admittedAt: admission.admitted_at, dischargedAt: admission.discharged_at, dischargedBy: admission.dischargedBy, summary: admission.summary
    });
  });

  // earlier stays of one patient, so a summary can be opened again
  router.get('/discharged/:patientId', async (req, res) => {
    const patient = await findPatient(pool, req.params.patientId);
    const { rows } = await pool.query(
      'select id, admitted_at as "admittedAt", discharged_at as "dischargedAt" from admission where patient_id = $1 and discharged_at is not null order by id desc',
      [patient.id]
    );
    res.json({ stays: rows });
  });
}

module.exports = { dischargeRoutes };
