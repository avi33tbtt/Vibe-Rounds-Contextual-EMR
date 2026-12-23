const express = require('express');
const crypto = require('node:crypto');
const { bad, text, date } = require('./values');
const { audit } = require('../auth/audit');

const GENDERS = ['female', 'male', 'other', 'unknown'];
const FIELDS = `i.patient_id as id, i.mrn, i.name, i.phone, p.gender, p.birth_date::text as "birthDate"`;
const FROM = 'from patient_identity i join patient p on p.fhir_resource_id = i.patient_id';
const like = (s) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

async function addPatient(client, body) {
  const name = text(body.name, 'Name', { required: true });
  const phone = text(body.phone, 'Phone', { max: 30 });
  const gender = body.gender || 'unknown';
  if (!GENDERS.includes(gender)) throw bad(`Gender is one of: ${GENDERS.join(', ')}.`);
  const birthDate = date(body.birthDate, 'Birth date');
  const id = crypto.randomUUID();
  const resource = { resourceType: 'Patient', id, gender, ...(birthDate && { birthDate }) };
  await client.query(
    'insert into patient (fhir_resource_id, patient_id, gender, birth_date, json_content) values ($1, $1, $2, $3, $4)',
    [id, gender, birthDate, resource]
  );
  await client.query('insert into patient_identity (patient_id, name, phone) values ($1, $2, $3)', [id, name, phone]);
  return (await client.query(`select ${FIELDS} ${FROM} where i.patient_id = $1`, [id])).rows[0];
}

async function findPatient(db, id) {
  const { rows } = await db.query(`select ${FIELDS} ${FROM} where i.patient_id = $1`, [id]);
  if (!rows.length) throw bad('No such patient.', 404);
  return rows[0];
}

function patientRoutes(pool) {
  const router = express.Router();
  router.use(express.json({ limit: '20kb' }));

  router.get('/', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) return res.json({ patients: [] });
    const { rows } = await pool.query(
      `select ${FIELDS} ${FROM} where i.name ilike $1 or i.mrn ilike $1 or i.phone ilike $1 order by i.name, i.mrn limit 50`,
      [like(q)]
    );
    res.json({ patients: rows });
  });

  router.post('/', async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query('begin');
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

  router.get('/:id', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    await audit(pool, req.user, 'patient.open', { patient: patient.id });
    res.json({ patient });
  });

  return router;
}

module.exports = { patientRoutes, findPatient, addPatient };
