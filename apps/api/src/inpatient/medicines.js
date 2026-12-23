// Medicine orders for a stay, and what happened to each dose.
const express = require('express');
const crypto = require('node:crypto');
const { bad, text } = require('../records/values');
const { prepare, insertRecord, inTransaction } = require('../records/routes');
const { KINDS } = require('../records/kinds');
const { concept } = require('../records/coding');
const { checkPatient } = require('../prescribing/checks');
const { accept } = require('../prescribing/routes');
const { readItem, line, dosage, UNITS, ROUTES, FREQUENCIES } = require('../prescribing/items');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');
const { current } = require('./admissions');

// a second "given" sooner than this is taken for the same dose recorded twice
const SAME_DOSE_MINUTES = 30;

async function orderDose(db, user, admission, { item, overrides }) {
  const read = readItem(item, 0);
  await db.query("select pg_advisory_xact_lock(hashtext('emr-rx-' || $1))", [admission.patient_id]);
  const planned = (await concept(db, read.concept, 'Medicine')).json;
  const checks = accept(await checkPatient(db, admission.patient_id, [planned]), overrides);
  const recordId = crypto.randomUUID();
  const { columns, resource } = await prepare(db, KINDS.medication, admission.patient_id, recordId,
    { concept: read.concept, encounterId: admission.encounter_id });
  resource.dosage = [dosage(read)];
  await insertRecord(db, 'medication', KINDS.medication, admission.patient_id, recordId, columns, resource);
  const { concept: _asked, ...rest } = read;
  const { rows } = await db.query(
    'insert into med_order (admission_id, record_id, item, checks, ordered_by) values ($1, $2, $3, $4, $5) returning id',
    [admission.id, recordId, { ...rest, medicine: resource.medicationCodeableConcept.text, text: line(read) }, checks, user.id]
  );
  await audit(db, user, 'medorder.add', { id: rows[0].id, overridden: checks.warnings.length });
  return rows[0].id;
}

// also used at discharge
async function stopOrder(db, user, order, reason) {
  await db.query('update med_order set stopped_by = $2, stopped_at = now(), stop_reason = $3 where id = $1', [order.id, user.id, reason]);
  await db.query(
    `update medication set json_content = jsonb_set(json_content, '{status}', '"stopped"'), imported_at = now()
     where fhir_resource_id = $1 and json_content ->> 'status' = 'active'`, [order.record_id]
  );
  await audit(db, user, 'medorder.stop', { id: order.id });
}

async function openOrder(db, admission, id) {
  const { rows } = await db.query('select * from med_order where id = $1 and admission_id = $2 for update', [number(id), admission.id]);
  if (!rows.length) throw bad('No such medicine order.', 404);
  if (rows[0].stopped_at) throw bad('This medicine order was stopped.', 409);
  return rows[0];
}

function medicineRoutes(router, pool) {
  const json = express.json({ limit: '10kb' });
  const doctor = requireUser(pool, 'doctor');

  router.get('/:admissionId/medicines', async (req, res) => {
    const { rows } = await pool.query(
      `select m.id, m.item, m.checks, u.username as "orderedBy", m.ordered_at as "orderedAt", m.stopped_at as "stoppedAt", m.stop_reason as "stopReason",
         coalesce((select json_agg(json_build_object('outcome', a.outcome, 'reason', a.reason, 'at', a.at, 'by', w.username) order by a.id desc)
           from administration a join app_user w on w.id = a.recorded_by where a.med_order_id = m.id), '[]') as doses
       from med_order m join app_user u on u.id = m.ordered_by where m.admission_id = $1 order by m.id`,
      [number(req.params.admissionId)]
    );
    await audit(pool, req.user, 'medorder.list', { admission: number(req.params.admissionId) });
    res.json({ orders: rows, choices: { units: UNITS, routes: ROUTES, frequencies: FREQUENCIES } });
  });

  router.post('/:admissionId/medicines', doctor, json, async (req, res) => {
    try {
      const id = await inTransaction(pool, async (client) =>
        orderDose(client, req.user, await current(client, req.params.admissionId), req.body || {}));
      res.status(201).json({ id });
    } catch (err) {
      if (err.checks) return res.status(409).json({ error: err.message, checks: err.checks });
      throw err;
    }
  });

  router.post('/:admissionId/medicines/:orderId/stop', doctor, json, async (req, res) => {
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    await inTransaction(pool, async (client) => {
      const admission = await current(client, req.params.admissionId);
      await stopOrder(client, req.user, await openOrder(client, admission, req.params.orderId), reason);
    });
    res.json({ stopped: number(req.params.orderId) });
  });

  router.post('/:admissionId/medicines/:orderId/doses', json, async (req, res) => {
    const { outcome } = req.body || {};
    if (!['given', 'missed', 'held'].includes(outcome)) throw bad('A dose is given, missed or held.');
    const reason = text(req.body.reason, 'A reason', { max: 500, required: outcome !== 'given' });
    await inTransaction(pool, async (client) => {
      const admission = await current(client, req.params.admissionId);
      const order = await openOrder(client, admission, req.params.orderId);
      if (outcome === 'given') {
        const recent = await client.query(
          "select 1 from administration where med_order_id = $1 and outcome = 'given' and at > now() - make_interval(mins => $2)",
          [order.id, SAME_DOSE_MINUTES]
        );
        if (recent.rowCount) throw bad(`A dose was recorded as given in the last ${SAME_DOSE_MINUTES} minutes.`, 409);
      }
      await client.query('insert into administration (med_order_id, outcome, reason, recorded_by) values ($1, $2, $3, $4)',
        [order.id, outcome, reason, req.user.id]);
      await audit(client, req.user, 'medorder.dose', { id: order.id, outcome });
    });
    res.status(201).json({ outcome });
  });
}

module.exports = { medicineRoutes, stopOrder };
