// Values over time for the trend fields of one form, read from the clinical records.
const express = require('express');
const { fieldsOf, forEmr, checkValue } = require('@emr/core/src/form-logic.mjs');
const { findForm } = require('./routes');
const { findPatient } = require('../records/patients');
const { isPatientReported } = require('../patient/mark');

function trendRoutes(pool) {
  const router = express.Router({ mergeParams: true });

  router.get('/:formId/:version', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const form = JSON.parse((await findForm(pool, req.params.formId, req.params.version)).body);
    const series = [];
    for (const field of fieldsOf(form)) {
      if (field.chart !== 'trend' || !field.code || !forEmr(field)) continue;
      const { rows } = await pool.query(
        `select to_char(effective_date, 'YYYY-MM-DD') as date, value::float as value, unit, json_content as resource from observation
         where patient_id = $1 and code_system = $2 and code = $3 and value is not null
           and json_content ->> 'status' is distinct from 'entered-in-error'
         order by effective_date, id`,
        [patient.id, field.code.system, field.code.code]
      );
      series.push({ fieldId: field.id, label: field.label, unit: field.unit || null, points: rows.map(({ resource, ...p }) => {
        const reported = isPatientReported(resource);
        return reported ? { ...p, reported, flags: checkValue(field, p.value, p.unit ?? undefined) } : p;
      }) });
    }
    res.json({ series });
  });

  return router;
}

module.exports = { trendRoutes };
