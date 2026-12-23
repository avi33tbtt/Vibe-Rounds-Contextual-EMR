// The doctor's view of what a patient sent: each value as the record now stands, with its flags.
const express = require('express');
const { fieldsOf, checkValue } = require('@emr/core/src/form-logic.mjs');
const { isError } = require('../records/corrections');
const { findPatient } = require('../records/patients');
const { TABLES } = require('../forms/responses');

async function reportedEntries(db, patientId) {
  const all = Object.values(TABLES).map((t) => `select fhir_resource_id, json_content from ${t} where patient_id = $1`).join(' union all ');
  const { rows } = await db.query(
    `select e.entry_id as id, e.channel, e.value, e.unit, e.record_id as "recordId", r.json_content as resource,
       to_char(e.effective_date, 'YYYY-MM-DD') as date, d.body, a.field_id as "fieldId"
     from patient_entry e join assignment a on a.id = e.assignment_id join form_definition d on d.id = a.form_definition_id
     left join (${all}) r on r.fhir_resource_id = e.record_id
     where e.patient_id = $1 order by e.effective_date desc, e.created_at desc limit 200`, [patientId]
  );
  return rows.filter((r) => !r.resource || !isError(r.resource)).map(({ body, fieldId, resource, ...e }) => {
    const field = fieldsOf(JSON.parse(body)).find((f) => f.id === fieldId);
    // a correction by the clinic changes the value shown and what is flagged
    const value = resource?.valueQuantity?.value ?? e.value;
    const unit = (resource?.valueQuantity ? resource.valueQuantity.unit : e.unit) || null;
    const shown = field.options?.find((o) => o.value === value)?.label ?? value;
    return { ...e, label: field.label, value: shown, unit, flags: checkValue(field, value, unit ?? undefined) };
  });
}

function reportedRoutes(pool) {
  const router = express.Router({ mergeParams: true });
  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    res.json({ entries: await reportedEntries(pool, patient.id) });
  });
  return router;
}

module.exports = { reportedRoutes };
