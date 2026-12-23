// How a clinical record says that the patient reported it. Kept through corrections and exports.
const REPORTED = { system: 'urn:emr:source', code: 'patient-reported' };

const isPatientReported = (resource) => Boolean(resource?.meta?.tag?.some((t) => t.system === REPORTED.system && t.code === REPORTED.code));

module.exports = { REPORTED, isPatientReported };
