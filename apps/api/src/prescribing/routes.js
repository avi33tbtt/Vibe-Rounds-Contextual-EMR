// Prescriptions of one patient. Each line is also a medicine record, so it shows in history, offers and export.
const express = require('express');
const { facilityName } = require('../admin/areas');
const crypto = require('node:crypto');
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { prepare, insertRecord, inTransaction } = require('../records/routes');
const { KINDS } = require('../records/kinds');
const { keepOld, markError, PRESCRIPTION } = require('../records/corrections');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { checkPatient } = require('./checks');
const { concept: readConcept } = require('../records/coding');
const { readItem, line, dosage, UNITS, ROUTES, FREQUENCIES } = require('./items');

const SELECT = `select p.id, p.encounter_id as "encounterId", p.items, u.username as "prescribedBy", p.issued_at as "issuedAt",
  p.cancelled_at as "cancelledAt", p.cancel_reason as "cancelReason", p.checks
  from prescription p join app_user u on u.id = p.prescribed_by`;

const planned = async (db, items) => Promise.all(items.map(async (i) => (await readConcept(db, i?.concept, 'Medicine')).json));

// every warning needs its own reason; checked again here, whatever the screen showed
function accept(checks, overrides) {
  const warnings = checks.warnings.map((w) => ({ ...w, reason: text(overrides?.[w.key], 'A reason', { max: 500 }) }));
  if (warnings.some((w) => !w.reason)) {
    throw Object.assign(bad('Give a reason for each warning, or change the prescription.', 409), { checks });
  }
  return { ...checks, warnings };
}

async function create(db, user, patientId, { items, encounterId, overrides }) {
  if (!Array.isArray(items) || !items.length || items.length > 20) throw bad('A prescription has 1 to 20 medicines.');
  const lines = items.map(readItem);
  // two prescriptions for one patient must not be checked past each other
  await db.query("select pg_advisory_xact_lock(hashtext('emr-rx-' || $1))", [patientId]);
  const checks = accept(await checkPatient(db, patientId, await planned(db, lines)), overrides);
  const next = (await db.query("select nextval('prescription_id_seq')::int as id")).rows[0].id;
  const stored = [];
  for (const item of lines) {
    const recordId = crypto.randomUUID();
    const { columns, resource } = await prepare(db, KINDS.medication, patientId, recordId, { concept: item.concept, encounterId });
    resource.identifier = [{ system: PRESCRIPTION, value: String(next) }];
    resource.dosage = [dosage(item)];
    await insertRecord(db, 'medication', KINDS.medication, patientId, recordId, columns, resource);
    const coding = resource.medicationCodeableConcept.coding?.[0];
    const { concept: _asked, ...rest } = item;
    stored.push({
      ...rest, recordId, medicine: resource.medicationCodeableConcept.text,
      system: coding?.system || null, code: coding?.code || null, text: line(item)
    });
  }
  await db.query('insert into prescription (id, patient_id, encounter_id, items, prescribed_by, checks) values ($1, $2, $3, $4, $5, $6)',
    [next, patientId, encounterId || null, JSON.stringify(stored), user.id, JSON.stringify(checks)]);
  await audit(db, user, 'prescription.issue', { id: next, patient: patientId, overridden: checks.warnings.length });
  return next;
}

async function find(db, patientId, id) {
  const number = /^\d{1,9}$/.test(id) ? Number(id) : 0;
  const { rows } = await db.query(`${SELECT} where p.id = $1 and p.patient_id = $2`, [number, patientId]);
  if (!rows.length) throw bad('No such prescription.', 404);
  return rows[0];
}

function prescriptionRoutes(pool, env = process.env) {
  const router = express.Router({ mergeParams: true });
  router.use(express.json({ limit: '40kb' }));
  const doctor = requireUser(pool, 'doctor');

  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { rows } = await pool.query(`${SELECT} where p.patient_id = $1 order by p.id desc limit 50`, [patient.id]);
    res.json({ prescriptions: rows, choices: { units: UNITS, routes: ROUTES, frequencies: FREQUENCIES } });
  });

  router.post('/check', doctor, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length > 20) throw bad('Send up to 20 medicines.');
    res.json(await checkPatient(pool, patient.id, await planned(pool, items)));
  });

  router.post('/', doctor, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    let id;
    try {
      id = await inTransaction(pool, (client) => create(client, req.user, patient.id, req.body || {}));
    } catch (err) {
      if (err.checks) return res.status(409).json({ error: err.message, checks: err.checks });
      throw err;
    }
    res.status(201).json({ prescription: await find(pool, patient.id, String(id)) });
  });

  // everything that goes on paper, from the stored prescription
  router.get('/:prescriptionId/print', async (req, res) => {
    const { mrn, name, gender, birthDate, birthEstimated, id } = await findPatient(pool, req.params.id);
    const prescription = await find(pool, id, req.params.prescriptionId);
    if (prescription.cancelledAt) throw bad('A cancelled prescription is not printed.', 409);
    await audit(pool, req.user, 'prescription.print', { id: prescription.id });
    // override reasons are for the clinic record, not for the paper the patient takes away
    delete prescription.checks;
    res.json({
      facility: await facilityName(pool, env),
      patient: { mrn, name, gender, born: birthEstimated ? `about ${birthDate.slice(0, 4)}` : birthDate },
      prescription
    });
  });

  router.post('/:prescriptionId/cancel', doctor, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    await inTransaction(pool, async (client) => {
      const found = await find(client, patient.id, req.params.prescriptionId);
      const done = await client.query(
        'update prescription set cancelled_by = $2, cancelled_at = now(), cancel_reason = $3 where id = $1 and cancelled_at is null',
        [found.id, req.user.id, reason]
      );
      if (!done.rowCount) throw bad('This prescription is already cancelled.', 409);
      for (const { recordId } of found.items) {
        const old = await keepOld(client, { table: 'medication', patientId: patient.id, id: recordId, action: 'entered-in-error', reason, user: req.user, prescription: true });
        await client.query('update medication set json_content = $2, imported_at = now() where fhir_resource_id = $1', [recordId, markError(old)]);
      }
      await audit(client, req.user, 'prescription.cancel', { id: found.id });
    });
    res.json({ prescription: await find(pool, patient.id, req.params.prescriptionId) });
  });

  return router;
}

module.exports = { prescriptionRoutes, create, accept };
