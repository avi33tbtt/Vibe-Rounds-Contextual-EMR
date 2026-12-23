// A record is changed only through here, and the old row is kept.
const { bad, text } = require('./values');
const { KEPT } = require('./coding');

const isError = (r) => r.status === 'entered-in-error' || r.verificationStatus?.coding?.[0]?.code === 'entered-in-error';

// Condition and AllergyIntolerance mark it in verificationStatus and drop clinicalStatus, as FHIR requires
function markError(resource) {
  const { clinicalStatus: _drop, ...rest } = resource;
  const system = { Condition: 'condition-ver-status', AllergyIntolerance: 'allergyintolerance-verification' }[resource.resourceType];
  if (!system) return { ...resource, status: 'entered-in-error' };
  return { ...rest, verificationStatus: { coding: [{ system: `http://terminology.hl7.org/CodeSystem/${system}`, code: 'entered-in-error' }] } };
}

// fields left blank in a correction keep what the record already says
function keptInput(r) {
  const coded = r.code || r.vaccineCode || r.medicationCodeableConcept;
  return {
    ...(coded && { concept: { [KEPT]: coded } }),
    type: r.class?.code, start: r.period?.start, end: r.period?.end,
    onset: r.onsetDateTime,
    value: r.valueQuantity?.value ?? r.valueString ?? r.valueBoolean,
    unit: r.valueQuantity?.unit,
    effective: r.effectiveDateTime,
    prescribed: r.effectiveDateTime, dosage: r.dosage?.[0]?.text,
    performed: r.performedDateTime,
    occurred: r.occurrenceDateTime,
    reaction: r.reaction?.[0]?.manifestation?.[0]?.text, severity: r.reaction?.[0]?.severity,
    encounterId: r.encounter?.reference?.replace('Encounter/', '')
  };
}

// marks a medicine record that a prescription wrote
const PRESCRIPTION = 'urn:emr:prescription';

// locks the row, refuses a second error mark and copies it to history
async function keepOld(client, { table, patientId, id, action, reason, user, prescription = false }) {
  const why = text(reason, 'A reason', { max: 500, required: true });
  const { rows } = await client.query(
    `select json_content as resource, to_jsonb(t) as row from ${table} t where fhir_resource_id = $1 and patient_id = $2 for update`,
    [id, patientId]
  );
  if (!rows.length) throw bad('No such record.', 404);
  if (isError(rows[0].resource)) throw bad('This record is marked entered in error and cannot be changed.', 409);
  // otherwise the record and the printed prescription could say different things
  if (!prescription && rows[0].resource.identifier?.some((i) => i.system === PRESCRIPTION)) {
    throw bad('This medicine is on a prescription. Cancel the prescription and write a new one.', 409);
  }
  await client.query(
    'insert into record_history (kind, fhir_resource_id, action, reason, old_row, changed_by) values ($1, $2, $3, $4, $5, $6)',
    [table, id, action, why, rows[0].row, user.id]
  );
  return rows[0].resource;
}

module.exports = { isError, markError, keptInput, keepOld, PRESCRIPTION };
