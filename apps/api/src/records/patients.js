const express = require('express');
const { facilityName } = require('../admin/areas');
const crypto = require('node:crypto');
const { bad } = require('./values');
const { registration } = require('./registration');
const { likelyDuplicates } = require('./duplicates');
const { audit } = require('../auth/audit');

const FIELDS = `i.patient_id as id, i.mrn, i.name, i.phone, p.gender, p.birth_date::text as "birthDate",
  i.address, i.birth_estimated as "birthEstimated"`;
const FROM = 'from patient_identity i join patient p on p.fhir_resource_id = i.patient_id';
const like = (s) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

async function addPatient(client, body) {
  const { name, gender, birthDate, estimated, phone, address } = registration(body);
  const id = crypto.randomUUID();
  // FHIR allows a year alone, which is all an age can tell
  const resource = { resourceType: 'Patient', id, gender, birthDate: estimated ? birthDate.slice(0, 4) : birthDate };
  await client.query(
    'insert into patient (fhir_resource_id, patient_id, gender, birth_date, json_content) values ($1, $1, $2, $3, $4)',
    [id, gender, birthDate, resource]
  );
  await client.query('insert into patient_identity (patient_id, name, phone, address, birth_estimated) values ($1, $2, $3, $4, $5)',
    [id, name, phone, address, estimated]);
  return (await client.query(`select ${FIELDS} ${FROM} where i.patient_id = $1`, [id])).rows[0];
}

async function findPatient(db, id) {
  const { rows } = await db.query(
    `select ${FIELDS}, (select k.mrn from patient_identity k where k.patient_id = i.merged_into) as "mergedInto" ${FROM} where i.patient_id = $1`, [id]
  );
  if (!rows.length) throw bad('No such patient.', 404);
  const { mergedInto, ...patient } = rows[0];
  // nothing is read or added under a record that was merged away
  if (mergedInto) throw bad(`This record was merged into ${mergedInto}. Open that one.`, 409);
  return patient;
}

function patientRoutes(pool, env = process.env) {
  const router = express.Router();
  router.use(express.json({ limit: '20kb' }));

  router.get('/', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) return res.json({ patients: [] });
    const { rows } = await pool.query(
      `select ${FIELDS}, (select k.mrn from patient_identity k where k.patient_id = i.merged_into) as "mergedInto" ${FROM} where i.name ilike $1 or i.mrn ilike $1 or i.phone ilike $1 order by i.name, i.mrn limit 50`,
      [like(q)]
    );
    res.json({ patients: rows });
  });

  router.post('/', async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      if (req.body?.confirmNew !== true) {
        const matches = await likelyDuplicates(client, registration(req.body || {}));
        if (matches.length) {
          await client.query('rollback');
          return res.status(409).json({ error: 'This person may already be registered.', matches });
        }
      }
      const patient = await addPatient(client, req.body || {});
      await audit(client, req.user, 'patient.add', { patient: patient.id });
      await client.query('commit');
      res.status(201).json({ patient });
    } catch (err) {
      await client.query('rollback');
      throw err;
    } finally {
      client.release();
    }
  });

  // what goes on the printed card; the facility name is set at install
  router.get('/:id/card', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    await audit(pool, req.user, 'patient.card', { patient: patient.id });
    const { mrn, name, gender, birthDate, birthEstimated } = patient;
    res.json({ card: { facility: await facilityName(pool, env), number: mrn, name, gender, born: birthEstimated ? `about ${birthDate.slice(0, 4)}` : birthDate } });
  });

  router.get('/:id', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    await audit(pool, req.user, 'patient.open', { patient: patient.id });
    res.json({ patient });
  });

  return router;
}

module.exports = { patientRoutes, findPatient, addPatient };
