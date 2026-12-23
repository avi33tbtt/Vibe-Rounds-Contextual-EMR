// Reads the clinical tables as FHIR R4 resources. The result still holds identifiable detail:
// it must go through deidentify() before it leaves the EMR.
const { isError } = require('../records/corrections');

// table -> resource type, in the order they appear in a file
const TABLES = {
  patient: 'Patient', encounter: 'Encounter', observation: 'Observation', diagnosis: 'Condition', procedure: 'Procedure',
  immunization: 'Immunization', medication: 'MedicationStatement', allergy: 'AllergyIntolerance'
};

// patientIds null means everyone; records marked entered in error are left out
async function readResources(db, patientIds = null) {
  const resources = [];
  for (const table of Object.keys(TABLES)) {
    const { rows } = await db.query(
      `select json_content as resource from ${table} where ($1::text[] is null or patient_id = any($1))
         and patient_id not in (select patient_id from patient_identity where merged_into is not null) order by id`,
      [patientIds]
    );
    resources.push(...rows.map((r) => r.resource).filter((r) => !isError(r)));
  }
  return resources;
}

const toNdjson = (resources) => resources.map((r) => `${JSON.stringify(r)}\n`).join('');
const toBundle = (resources) => ({ resourceType: 'Bundle', type: 'collection', entry: resources.map((resource) => ({ resource })) });

module.exports = { TABLES, readResources, toNdjson, toBundle };
