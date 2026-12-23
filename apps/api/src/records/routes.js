// Records of one patient. Table and column names come only from kinds.js, never from a request.
const express = require('express');
const crypto = require('node:crypto');
const { bad } = require('./values');
const { KINDS } = require('./kinds');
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
      const values = { fhir_resource_id: id, fhir_resource_type: req.kind.resourceType, patient_id: patient.id, ...columns, json_content: resource };
      const names = Object.keys(values);
      await client.query(`insert into ${req.table} (${names.join(', ')}) values (${names.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(values));
      await audit(client, req.user, 'record.add', { kind: req.table, id });
      return { id, resource };
    });
    res.status(201).json({ record });
  });

  return router;
}

module.exports = { recordRoutes };
