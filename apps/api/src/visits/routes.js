// One screen for a visit: earlier visits, problems, medicines and allergies beside today's vitals and note.
const express = require('express');
const crypto = require('node:crypto');
const { bad } = require('../records/values');
const { findPatient } = require('../records/patients');
const { prepare, insertRecord, inTransaction } = require('../records/routes');
const { KINDS } = require('../records/kinds');
const { keepOld, keptInput, isError } = require('../records/corrections');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { VITALS } = require('./vitals');
const { TEXT, readText } = require('./text');
const { signingRoutes } = require('./signing');

const NOTE = `n.encounter_id as id, n.complaint, n.history, n.examination, n.plan, to_char(e.start_date, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as start,
  u.username as "updatedBy", n.updated_at as "updatedAt", n.signed_version as "signedVersion"`;
const FROM = 'from visit_note n join encounter e on e.fhir_resource_id = n.encounter_id join app_user u on u.id = n.updated_by';
const LIVE = `coalesce(e.json_content ->> 'status', '') <> 'entered-in-error'`;

async function addRecord(db, table, patientId, input) {
  const kind = KINDS[table];
  const id = crypto.randomUUID();
  const { columns, resource } = await prepare(db, kind, patientId, id, input);
  await insertRecord(db, table, kind, patientId, id, columns, resource);
  return id;
}

async function findVisit(db, patientId, visitId, lock = '') {
  const { rows } = await db.query(`select ${NOTE} ${FROM} where n.patient_id = $1 and n.encounter_id = $2 and ${LIVE} ${lock}`, [patientId, visitId]);
  if (!rows.length) throw bad('No such visit.', 404);
  return rows[0];
}

// the vitals recorded in one visit, newest first per code
async function visitVitals(db, patientId, visitId) {
  const { rows } = await db.query(
    `select fhir_resource_id as id, code, value::float8 as value, json_content as resource from observation
     where patient_id = $1 and json_content -> 'encounter' ->> 'reference' = $2 order by id desc`, [patientId, `Encounter/${visitId}`]
  );
  const found = {};
  for (const row of rows.filter((r) => !isError(r.resource))) {
    const vital = VITALS.find((v) => (row.code ? v.code === row.code : v.label === row.resource.code?.text));
    if (vital && !found[vital.key]) found[vital.key] = { id: row.id, value: row.value };
  }
  return found;
}

function readVitals(given = {}) {
  return VITALS.flatMap((vital) => {
    const raw = given[vital.key];
    if (raw === undefined || raw === null || String(raw).trim() === '') return [];
    const value = Number(raw);
    if (!Number.isFinite(value) || value < vital.min || value > vital.max) throw bad(`${vital.label} is ${vital.min} to ${vital.max} ${vital.unit}.`);
    return [{ vital, value }];
  });
}

const unsigned = (visit) => {
  if (visit.signedVersion) throw bad('This visit is signed. Amend it instead.', 409);
};

// a changed value is a correction, so the earlier one stays in the record history
async function saveVitals(db, user, patientId, visitId, given) {
  const recorded = await visitVitals(db, patientId, visitId);
  for (const { vital, value } of readVitals(given)) {
    const old = recorded[vital.key];
    if (old?.value === value) continue;
    if (old) {
      const resource = await keepOld(db, { table: 'observation', patientId, id: old.id, action: 'correct', reason: 'changed during the visit', user });
      const next = await prepare(db, KINDS.observation, patientId, old.id, { ...keptInput(resource), value });
      await db.query('update observation set value = $2, json_content = $3, imported_at = now() where fhir_resource_id = $1',
        [old.id, value, next.resource]);
      continue;
    }
    const loaded = await db.query('select 1 from concept where system = $1 and code = $2 and active', [vital.system, vital.code]);
    await addRecord(db, 'observation', patientId, {
      concept: loaded.rowCount ? { system: vital.system, code: vital.code } : { text: vital.label },
      value, unit: vital.unit, encounterId: visitId
    });
  }
}

function visitRoutes(pool) {
  const router = express.Router({ mergeParams: true });
  router.use(express.json({ limit: '40kb' }));
  const doctor = requireUser(pool, 'doctor');

  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { rows } = await pool.query(`select ${NOTE} ${FROM} where n.patient_id = $1 and ${LIVE} order by e.start_date desc, n.id desc limit 50`, [patient.id]);
    await audit(pool, req.user, 'visit.list', { patient: patient.id });
    res.json({ visits: rows, vitals: VITALS });
  });

  router.post('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const visitId = await inTransaction(pool, async (client) => {
      const id = await addRecord(client, 'encounter', patient.id, { type: req.body?.type });
      await client.query('insert into visit_note (encounter_id, patient_id, updated_by) values ($1, $2, $3)', [id, patient.id, req.user.id]);
      await audit(client, req.user, 'visit.start', { id, patient: patient.id });
      return id;
    });
    res.status(201).json({ id: visitId });
  });

  router.get('/:visitId', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const visit = await findVisit(pool, patient.id, req.params.visitId);
    res.json({ visit, vitals: await visitVitals(pool, patient.id, visit.id) });
  });

  // vitals are for doctors and nurses; the written note is the doctor's
  router.post('/:visitId/vitals', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    await inTransaction(pool, async (client) => {
      const visit = await findVisit(client, patient.id, req.params.visitId, 'for update of n');
      unsigned(visit);
      await saveVitals(client, req.user, patient.id, visit.id, req.body?.vitals);
      await audit(client, req.user, 'visit.vitals', { id: visit.id });
    });
    res.json({ vitals: await visitVitals(pool, patient.id, req.params.visitId) });
  });

  router.post('/:visitId/note', doctor, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const values = readText(req.body);
    await inTransaction(pool, async (client) => {
      const visit = await findVisit(client, patient.id, req.params.visitId, 'for update of n');
      unsigned(visit);
      await client.query(
        `update visit_note set ${TEXT.map((name, i) => `${name} = $${i + 3}`).join(', ')}, updated_by = $2, updated_at = now() where encounter_id = $1`,
        [visit.id, req.user.id, ...values]
      );
      await audit(client, req.user, 'visit.note', { id: visit.id });
    });
    res.json({ visit: await findVisit(pool, patient.id, req.params.visitId) });
  });

  signingRoutes(router, pool, doctor, { findVisit, visitVitals });

  return router;
}

module.exports = { visitRoutes, findVisit, addRecord };
