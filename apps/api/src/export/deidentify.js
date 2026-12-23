// Builds each exported resource from a list of allowed fields, so anything not named here stays in the EMR.
const crypto = require('node:crypto');
const { fieldsOf } = require('@emr/core/src/form-logic.mjs');

const { REPORTED, isPatientReported } = require('../patient/mark');

const UNCODED = 'Uncoded';
// units are typed by people, so only known ones pass
const UNITS = ['%', 'mg/dL', 'g/dL', 'mmol/L', 'umol/L', 'mmol/mol', 'mEq/L', 'U/L', 'IU/L', 'mIU/L', 'ng/mL', 'pg/mL',
  'ug/dL', 'kg', 'g', 'cm', 'm', 'kg/m2', 'mm[Hg]', '/min', 'Cel', '[degF]', 'mL', 'L', 'mm/h', '10*3/uL', '10*6/uL',
  'fL', 'pg', 'mL/min/{1.73_m2}'];
const DAY = 86400000;

async function loadContext(db) {
  const key = (await db.query('select key from export_key')).rows[0].key;
  const births = await db.query('select patient_id as id, birth_date::text as born from patient where birth_date is not null');
  const units = new Set(UNITS);
  for (const { body } of (await db.query('select body from form_definition')).rows) {
    for (const field of fieldsOf(JSON.parse(body))) if (field.unit) units.add(field.unit);
  }
  return { key, units, born: new Map(births.rows.map((r) => [r.id, r.born])) };
}

const pseudonym = (key, id) => crypto.createHmac('sha256', key).update(String(id)).digest('hex').slice(0, 32);

// system, code and terminology name only; typed text and source names are dropped
function concept(value) {
  const coding = (value?.coding || []).filter((c) => c.system && c.code)
    .map(({ system, code, display }) => ({ system, code, ...(display && { display }) }));
  return coding.length ? { coding, text: coding[0].display || coding[0].code } : { text: UNCODED };
}

function deidentify(resources, { key, units, born }) {
  return resources.map((r) => {
    const own = r.resourceType === 'Patient' ? r.id : (r.subject || r.patient).reference.replace('Patient/', '');
    const id = pseudonym(key, r.id);
    const out = { resourceType: r.resourceType, id };
    if (r.resourceType === 'Patient') {
      return { ...out, gender: r.gender, ...(r.birthDate && { birthDate: r.birthDate.slice(0, 4) }) };
    }
    out[r.patient ? 'patient' : 'subject'] = { reference: `Patient/${pseudonym(key, own)}` };
    if (isPatientReported(r)) out.meta = { tag: [REPORTED] };
    if (r.encounter) out.encounter = { reference: `Encounter/${pseudonym(key, r.encounter.reference.replace('Encounter/', ''))}` };

    // an event on the birth date (a day either way, for time zones) would give it away
    const birth = born.get(own);
    const when = (v) => (birth && Math.abs(Date.parse(v.slice(0, 10)) - Date.parse(birth)) <= DAY ? v.slice(0, 4) : v);
    for (const name of ['effectiveDateTime', 'onsetDateTime', 'recordedDate', 'performedDateTime', 'occurrenceDateTime']) {
      if (r[name]) out[name] = when(r[name]);
    }
    if (r.period) out.period = Object.fromEntries(Object.entries(r.period).map(([k, v]) => [k, when(v)]));
    for (const name of ['status', 'class', 'clinicalStatus']) if (r[name]) out[name] = r[name];
    for (const name of ['code', 'vaccineCode', 'medicationCodeableConcept']) if (r[name]) out[name] = concept(r[name]);

    if (r.valueQuantity && (!r.valueQuantity.unit || units.has(r.valueQuantity.unit))) out.valueQuantity = r.valueQuantity;
    else if (typeof r.valueBoolean === 'boolean') out.valueBoolean = r.valueBoolean;
    else if (r.resourceType === 'Observation') {
      out.dataAbsentReason = { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/data-absent-reason', code: 'masked' }] };
    }
    if (r.reaction) out.reaction = r.reaction.map(({ severity }) => ({ manifestation: [{ text: UNCODED }], ...(severity && { severity }) }));
    return out;
  });
}

module.exports = { deidentify, loadContext, pseudonym };
