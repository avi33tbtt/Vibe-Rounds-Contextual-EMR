// Records of one patient. Table and column names come only from kinds.js, never from a request.
const express = require('express');
const crypto = require('node:crypto');
const { bad } = require('./values');
const { KINDS } = require('./kinds');
const { markError, keptInput, keepOld } = require('./corrections');
const { findPatient } = require('./patients');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');

const READ = ['doctor', 'nurse'];

async function inTransaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}

async function insertRecord(db, table, kind, patientId, id, columns, resource) {
  const values = { fhir_resource_id: id, fhir_resource_type: kind.resourceType, patient_id: patientId, ...columns, json_content: resource };
  const names = Object.keys(values);
  await db.query(`insert into ${table} (${names.join(', ')}) values (${names.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(values));
}

// builds the columns and the resource; patient and visit references are set here
async function prepare(db, kind, patientId, id, input) {
  const { columns, resource } = await kind.build(db, input);
  const full = { resourceType: kind.resourceType, id, ...resource };
  full[kind.patientKey || 'subject'] = { reference: `Patient/${patientId}` };
  if (input.encounterId && kind.resourceType !== 'Encounter') {
    const { rows } = await db.query('select 1 from encounter where fhir_resource_id = $1 and patient_id = $2', [String(input.encounterId), patientId]);
    if (!rows.length) throw bad('That visit does not belong to this patient.');
    full.encounter = { reference: `Encounter/${input.encounterId}` };
  }
  return { columns, resource: full };
}

function recordRoutes(pool) {
  const router = express.Router({ mergeParams: true });
  router.use(express.json({ limit: '20kb' }));

  router.param('kind', (req, _res, next, name) => {
    if (!Object.hasOwn(KINDS, name)) return next(bad('No such record kind.', 404));
    req.kind = KINDS[name];
    req.table = name;
    next();
  });

  router.get('/:kind', requireUser(pool, ...READ), async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { rows } = await pool.query(
      `select fhir_resource_id as id, json_content as resource from ${req.table} where patient_id = $1 order by id desc`,
      [patient.id]
    );
    res.json({ records: rows });
  });

  const writer = (req, res, next) => requireUser(pool, ...req.kind.roles)(req, res, next);

  router.post('/:kind', writer, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const id = crypto.randomUUID();
    const record = await inTransaction(pool, async (client) => {
      const { columns, resource } = await prepare(client, req.kind, patient.id, id, req.body || {});
      await insertRecord(client, req.table, req.kind, patient.id, id, columns, resource);
      await audit(client, req.user, 'record.add', { kind: req.table, id });
      return { id, resource };
    });
    res.status(201).json({ record });
  });

  router.post('/:kind/:recordId/correct', writer, async (req, res) => {
    const { id: patientId, recordId } = req.params;
    const { reason, ...changes } = req.body || {};
    const given = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== '' && v !== null));
    const record = await inTransaction(pool, async (client) => {
      const old = await keepOld(client, { table: req.table, patientId, id: recordId, action: 'correct', reason, user: req.user });
      const { columns, resource } = await prepare(client, req.kind, patientId, recordId, { ...keptInput(old), ...given });
      // the time it was first recorded does not change
      if (old.recordedDate) resource.recordedDate = old.recordedDate;
      // a corrected value still started with the patient
      if (old.meta) resource.meta = old.meta;
      const names = Object.keys(columns);
      const set = [...names, 'json_content'].map((n, i) => `${n} = $${i + 2}`).join(', ');
      await client.query(`update ${req.table} set ${set}, imported_at = now() where fhir_resource_id = $1`,
        [recordId, ...Object.values(columns), resource]);
      await audit(client, req.user, 'record.correct', { kind: req.table, id: recordId });
      return { id: recordId, resource };
    });
    res.json({ record });
  });

  router.post('/:kind/:recordId/entered-in-error', writer, async (req, res) => {
    const { id: patientId, recordId } = req.params;
    const record = await inTransaction(pool, async (client) => {
      const old = await keepOld(client, { table: req.table, patientId, id: recordId, action: 'entered-in-error', reason: req.body?.reason, user: req.user });
      const resource = markError(old);
      await client.query(`update ${req.table} set json_content = $2, imported_at = now() where fhir_resource_id = $1`, [recordId, resource]);
      await audit(client, req.user, 'record.entered-in-error', { kind: req.table, id: recordId });
      return { id: recordId, resource };
    });
    res.json({ record });
  });

  router.get('/:kind/:recordId/history', requireUser(pool, ...READ), async (req, res) => {
    const { rows } = await pool.query(
      `select h.action, h.reason, h.changed_at as "changedAt", u.username as "changedBy", h.old_row -> 'json_content' as resource
       from record_history h join app_user u on u.id = h.changed_by
       where h.kind = $1 and h.fhir_resource_id = $2
         and exists (select 1 from ${req.table} t where t.fhir_resource_id = h.fhir_resource_id and t.patient_id = $3) order by h.id`,
      [req.table, req.params.recordId, req.params.id]
    );
    res.json({ history: rows });
  });

  return router;
}

module.exports = { recordRoutes, prepare, insertRecord, inTransaction };
