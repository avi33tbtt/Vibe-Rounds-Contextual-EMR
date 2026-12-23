// Counts for running the facility and for public health returns, over a span of days.
// Country-specific return formats belong in a country pack, not here.
const express = require('express');
const { bad, date } = require('../records/values');
const { audit } = require('../auth/audit');

const notError = (t) => `coalesce(${t}.json_content ->> 'status', '') <> 'entered-in-error'
  and coalesce(${t}.json_content -> 'verificationStatus' -> 'coding' -> 0 ->> 'code', '') <> 'entered-in-error'`;
const within = (column) => `${column} >= $1::date and ${column} < $2::date + 1`;

const OPERATIONAL = {
  'New patients': `select 'registered' as item, count(*) from patient_identity where merged_into is null and ${within('created_at')}`,
  Visits: `select encounter_type as item, count(*) from encounter e where ${within('start_date')} and ${notError('e')} group by 1`,
  Appointments: `select status as item, count(*) from appointment where ${within('starts_at')} group by 1`,
  Queue: `select status as item, count(*) from queue_token where ${within('day')} group by 1`,
  Admissions: `select 'admitted' as item, count(*) from admission where ${within('admitted_at')}
    union all select 'discharged', count(*) from admission where ${within('discharged_at')}`,
  Orders: `select category || ' ' || status as item, count(*) from clinical_order where ${within('ordered_at')} group by 1`
};

// age is at the last day of the span
const DIAGNOSES = `
  with seen as (
    select distinct d.code_system, d.code, d.json_content -> 'code' ->> 'text' as name, d.patient_id,
      p.gender, date_part('year', age($2::date, p.birth_date)) as age
    from diagnosis d join patient p on p.fhir_resource_id = d.patient_id
    where ${notError('d')}
      and ${within("coalesce(d.onset_date, (d.json_content ->> 'recordedDate')::timestamptz::date)")}
  )
  select code_system as system, code, min(name) as name, coalesce(gender, 'unknown') as gender,
    case when age is null then 'unknown' when age < 5 then '0-4' when age < 15 then '5-14'
      when age < 50 then '15-49' when age < 60 then '50-59' else '60+' end as "ageBand",
    count(distinct patient_id)::int as patients
  from seen group by 1, 2, 4, 5 order by 2, 4, 5`;

const VACCINES = `select vaccine_code as code, min(json_content -> 'vaccineCode' ->> 'text') as name, count(*)::int as doses
  from immunization i where ${within('occurrence_date')} and ${notError('i')} group by 1 order by 1`;

function reportRoutes(pool) {
  const router = express.Router();
  router.get('/', async (req, res) => {
    const from = date(req.query.from, 'From');
    const to = date(req.query.to, 'To', { future: true });
    if (!from || !to || from > to) throw bad('Give a first and last day, in order.');
    const span = [from, to];
    const operational = [];
    for (const [group, sql] of Object.entries(OPERATIONAL)) {
      for (const row of (await pool.query(sql, span)).rows) operational.push({ group, item: row.item, count: Number(row.count) });
    }
    const diagnoses = (await pool.query(DIAGNOSES, span)).rows;
    const immunisations = (await pool.query(VACCINES, span)).rows;
    await audit(pool, req.user, 'report.view', { from, to });
    res.json({ from, to, operational, diagnoses, immunisations });
  });
  return router;
}

module.exports = { reportRoutes };
