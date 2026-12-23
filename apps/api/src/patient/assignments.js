// Which fields a patient is asked to fill in. Only fields a form marks for the PHR can be picked.
const express = require('express');
const { fieldsOf } = require('@emr/core/src/form-logic.mjs');
const { findForm } = require('../forms/routes');
const { findPatient } = require('../records/patients');
const { bad, date } = require('../records/values');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');

const FREQUENCIES = ['once', 'daily', 'weekly', 'monthly'];
const forPhr = (field) => Boolean(field.audience?.includes('phr')) && !field.calculate;

// every assignment with its field; where is a fixed condition written here, never request text
async function listAssignments(db, patientId, where = 'true') {
  const { rows } = await db.query(
    `select a.id, a.field_id as "fieldId", a.frequency, a.start_date::text as start, a.end_date::text as "end",
       a.stopped_at as "stoppedAt", d.form_id as "formId", d.version, d.title, d.body
     from assignment a join form_definition d on d.id = a.form_definition_id
     where a.patient_id = $1 and ${where} order by a.id`, [patientId]
  );
  return rows.map(({ body, ...a }) => ({ ...a, field: fieldsOf(JSON.parse(body)).find((f) => f.id === a.fieldId) }));
}

function assignmentRoutes(pool) {
  const router = express.Router({ mergeParams: true });
  router.use(express.json({ limit: '20kb' }));

  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const rows = await listAssignments(pool, patient.id);
    res.json({ assignments: rows.map(({ field, ...a }) => ({ ...a, label: field.label })) });
  });

  router.post('/', requireUser(pool, 'doctor'), async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { formId, version, fieldIds, frequency } = req.body || {};
    if (!FREQUENCIES.includes(frequency)) throw bad(`Frequency is one of: ${FREQUENCIES.join(', ')}.`);
    const start = date(req.body.start, 'Start', { future: true }) || new Date().toISOString().slice(0, 10);
    const end = date(req.body.end, 'End', { future: true });
    if (end && end < start) throw bad('The end is before the start.');
    if (!Array.isArray(fieldIds) || !fieldIds.length || fieldIds.length > 50) throw bad('Pick at least one field.');
    const definition = await findForm(pool, formId, version);
    const fields = new Map(fieldsOf(JSON.parse(definition.body)).map((f) => [f.id, f]));
    const wanted = [...new Set(fieldIds.map(String))];
    for (const id of wanted) {
      const field = fields.get(id);
      if (!field || !forPhr(field)) throw bad(`"${id}" cannot be given to a patient.`);
    }

    const client = await pool.connect();
    try {
      await client.query('begin');
      for (const id of wanted) {
        await client.query(
          `insert into assignment (patient_id, form_definition_id, field_id, frequency, start_date, end_date, created_by)
           values ($1, $2, $3, $4, $5, $6, $7)`, [patient.id, definition.id, id, frequency, start, end, req.user.id]
        );
      }
      await audit(client, req.user, 'assignment.add', { patient: patient.id, formId, version, fieldIds: wanted });
      await client.query('commit');
    } catch (err) {
      await client.query('rollback');
      if (err.code === '23505') throw bad('One of these fields is already assigned. Stop it first. Nothing was changed.', 409);
      throw err;
    } finally {
      client.release();
    }
    res.status(201).json({ assigned: wanted });
  });

  router.post('/:assignmentId/stop', requireUser(pool, 'doctor'), async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const id = /^\d{1,9}$/.test(req.params.assignmentId) ? Number(req.params.assignmentId) : 0;
    const { rowCount } = await pool.query(
      'update assignment set stopped_at = now(), stopped_by = $3 where id = $1 and patient_id = $2 and stopped_at is null',
      [id, patient.id, req.user.id]
    );
    if (!rowCount) throw bad('No such running assignment.', 404);
    await audit(pool, req.user, 'assignment.stop', { patient: patient.id, id });
    res.json({ stopped: id });
  });

  return router;
}

module.exports = { assignmentRoutes, listAssignments, forPhr };
