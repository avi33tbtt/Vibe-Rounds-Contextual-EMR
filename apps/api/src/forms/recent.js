// The latest value of each code in the last 90 days, with where it came from. Shown beside a field, never saved by itself.
const express = require('express');
const { isError } = require('../records/corrections');
const { findPatient } = require('../records/patients');
const { isPatientReported } = require('../patient/mark');

const DAYS = 90;

function recentRoutes(pool) {
  const router = express.Router({ mergeParams: true });
  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { rows } = await pool.query(
      `select o.code_system, o.code, o.json_content as r, f.title as form
       from observation o
       left join lateral (
         select d.title from form_response s join form_definition d on d.id = s.form_definition_id
         where s.patient_id = o.patient_id and s.records @> jsonb_build_array(jsonb_build_object('id', o.fhir_resource_id))
         order by s.created_at limit 1
       ) f on true
       where o.patient_id = $1 and o.code is not null and o.effective_date >= (now() at time zone 'utc') - make_interval(days => $2)
       order by o.effective_date desc, o.id desc`,
      [patient.id, DAYS]
    );
    const recent = {};
    for (const { code_system: system, code, r, form } of rows) {
      const key = `${system}|${code}`;
      if (recent[key] || isError(r)) continue;
      recent[key] = {
        value: r.valueQuantity?.value ?? r.valueString ?? r.valueBoolean,
        unit: r.valueQuantity?.unit, date: r.effectiveDateTime.slice(0, 10),
        source: isPatientReported(r) ? 'reported by the patient' : form ? `form: ${form}` : 'entered directly'
      };
    }
    res.json({ recent });
  });
  return router;
}

module.exports = { recentRoutes };
