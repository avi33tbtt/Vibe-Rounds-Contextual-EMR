// Everything a demo needs, all synthetic: codes, form, staff, patients with history, and one patient who sends values.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createPool } = require('./db');
const { migrate } = require('./migrate');
const { loadDemo } = require('./load-demo');
const { createUser } = require('./auth/users');
const { importForm } = require('./forms/import');
const { saveResponses } = require('./forms/responses');
const { addPatient } = require('./records/patients');
const { prepare, insertRecord, inTransaction } = require('./records/routes');
const { KINDS } = require('./records/kinds');
const { hashPassword } = require('./auth/password');
const { saveEntry } = require('./patient/data');
const { listAssignments } = require('./patient/assignments');

const FORM = path.join(__dirname, '../../../packages/core/forms/dm2-monitoring.json');
const DM2 = { system: 'http://snomed.info/sct', code: '44054006' };
const USERS = ['admin', 'doctor', 'nurse'];
// name, gender, birth date, [fasting glucose, weight, systolic, diastolic] oldest visit first
const PEOPLE = [
  ['Demo Patient One', 'female', '1968-03-14', [[182, 74, 142, 90], [156, 73, 136, 86], [131, 71, 128, 82]]],
  ['Demo Patient Two', 'male', '1959-11-02', [[240, 88, 150, 94], [310, 87, 148, 92]]],
  ['Demo Patient Three', 'female', '1975-07-23', [[118, 63, 122, 78]]]
];
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

// the first patient has a sign-in, two assigned fields and a few home readings
async function patientSide(pool, patient, doctor, password) {
  await pool.query('insert into patient_account (patient_id, username, password_hash) values ($1, $2, $3)',
    [patient.id, 'demo-patient', await hashPassword(password)]);
  const form = (await pool.query("select id from form_definition where form_id = 'dm2-monitoring'")).rows[0];
  for (const field of ['fpg', 'weight']) {
    await pool.query(
      "insert into assignment (patient_id, form_definition_id, field_id, frequency, start_date, created_by) values ($1, $2, $3, 'daily', $4, $5)",
      [patient.id, form.id, field, daysAgo(60), doctor.id]
    );
  }
  const assignments = new Map((await listAssignments(pool, patient.id)).map((a) => [a.id, a]));
  const fpg = [...assignments.values()].find((a) => a.fieldId === 'fpg');
  for (const [index, [value, ago]] of [[148, 45], [320, 30], [126, 7]].entries()) {
    await saveEntry(pool, patient.id, 'phr', assignments, { id: `demo-entry-${index + 1}`, assignmentId: fpg.id, value, effective: daysAgo(ago) });
  }
}

async function seedDemo(pool, password) {
  if (typeof password !== 'string' || password.length < 10) throw new Error('Set EMR_PASSWORD to 10 or more characters.');
  const there = await pool.query(
    "select 1 from patient_identity where name like 'Demo Patient %' union all select 1 from app_user where username like 'demo-%'"
  );
  if (there.rows.length) throw new Error('Demo data is already here. Use an empty database to load it again.');

  await loadDemo(pool);
  const users = {};
  for (const role of USERS) users[role] = await createUser(pool, { username: `demo-${role}`, password, role });
  await importForm(pool, fs.readFileSync(FORM, 'utf8'), { user: users.admin });

  const patients = [];
  for (const [name, gender, birthDate, visits] of PEOPLE) {
    const patient = await inTransaction(pool, (client) => addPatient(client, { name, gender, birthDate }));
    patients.push(patient);
    await inTransaction(pool, async (client) => {
      const id = crypto.randomUUID();
      const { columns, resource } = await prepare(client, KINDS.diagnosis, patient.id, id, { concept: DM2, onset: daysAgo(900) });
      await insertRecord(client, 'diagnosis', KINDS.diagnosis, patient.id, id, columns, resource);
    });
    for (const [index, [fpg, weight, sbp, dbp]] of visits.entries()) {
      const items = [{ formId: 'dm2-monitoring', version: '0.1.0', answers: { fpg, weight, height: 162, sbp, dbp, hypo: false } }];
      await saveResponses(pool, { patientId: patient.id, user: users.doctor, items, effective: daysAgo((visits.length - index) * 90) });
    }
  }
  await patientSide(pool, patients[0], users.doctor, password);
  return { users: Object.values(users).map((u) => u.username), patients };
}

module.exports = { seedDemo };

if (require.main === module) {
  const pool = createPool();
  if (!pool) throw new Error('Set DATABASE_URL');
  migrate(pool)
    .then(() => seedDemo(pool, process.env.EMR_PASSWORD))
    .then(({ users, patients }) => console.log(`loaded ${patients.length} synthetic patients; sign in as ${users.join(', ')} with EMR_PASSWORD (patient app: demo-patient)`))
    .catch((err) => {
      console.error(err.message);
      // a restart finds the demo data already loaded, which is not a failure
      if (!err.message.startsWith('Demo data is already here')) process.exitCode = 1;
    })
    .finally(() => pool.end());
}
