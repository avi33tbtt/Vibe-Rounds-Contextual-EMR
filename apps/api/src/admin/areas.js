// Which part of the product a staff request belongs to. Module switches and roles use the same names.
const MODULES = ['appointments', 'prescribing', 'orders', 'inpatient', 'billing', 'pharmacy', 'patient-app'];
const AREAS = [...MODULES, 'records', 'visits', 'documents', 'forms', 'export', 'reports', 'merge'];

const UNDER_PATIENT = {
  records: 'records', visits: 'visits', prescriptions: 'prescribing', attachments: 'documents', letters: 'documents',
  orders: 'orders', responses: 'forms', offers: 'forms', recent: 'forms', trends: 'forms',
  invite: 'patient-app', assignments: 'patient-app', reported: 'patient-app'
};
const TOP = {
  lab: 'orders', critical: 'orders', wards: 'inpatient', inpatient: 'inpatient', billing: 'billing', pharmacy: 'pharmacy',
  appointments: 'appointments', queue: 'appointments', exports: 'export', reports: 'reports', merges: 'merge',
  forms: 'forms', 'visit-templates': 'visits'
};

// Express matches paths without regard to case, so this does too
function areaOf(url) {
  const [, , first, , third] = url.split('?')[0].toLowerCase().split('/');
  return (first === 'patients' ? UNDER_PATIENT[third] : TOP[first]) || null;
}

const moduleOff = async (pool, name) => (await pool.query('select 1 from module_off where module = $1', [name])).rowCount > 0;

async function facilityName(db, env) {
  const row = (await db.query('select name from facility')).rows[0];
  return row?.name || env.EMR_FACILITY_NAME || 'Demo clinic';
}

module.exports = { MODULES, AREAS, areaOf, moduleOff, facilityName };
