// Admission and transfer.
const express = require('express');
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { addRecord } = require('../visits/routes');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');

const BOARD = `select a.id, a.patient_id as "patientId", p.mrn, p.name, a.reason, a.admitted_at as "admittedAt",
  w.name as ward, b.label as bed, b.id as "bedId", u.username as "admittedBy"
  from admission a join patient_identity p on p.patient_id = a.patient_id join bed b on b.id = a.bed_id
  join ward w on w.id = b.ward_id join app_user u on u.id = a.admitted_by where a.discharged_at is null`;

// call inside a transaction: the admission stays as it is until the end of it
async function current(db, id) {
  const { rows } = await db.query('select * from admission where id = $1 for update', [number(id)]);
  if (!rows.length) throw bad('No such admission.', 404);
  if (rows[0].discharged_at) throw bad('This patient has been discharged.', 409);
  return rows[0];
}

async function takeBed(db, bedId, work) {
  const found = await db.query('select 1 from bed where id = $1', [number(String(bedId))]);
  if (!found.rowCount) throw bad('Choose a bed.', 404);
  try {
    return await work(number(String(bedId)));
  } catch (err) {
    if (err.constraint === 'admission_bed_taken') throw bad('That bed is occupied.', 409);
    if (err.constraint === 'admission_patient_in') throw bad('This patient is already admitted.', 409);
    throw err;
  }
}

const moved = (db, admissionId, bedId, reason, user) => db.query(
  'insert into bed_move (admission_id, bed_id, reason, user_id) values ($1, $2, $3, $4)', [admissionId, bedId, reason, user.id]
);

function admissionRoutes(router, pool) {
  const json = express.json({ limit: '4kb' });

  router.get('/', async (req, res) => {
    const { rows } = await pool.query(`${BOARD} order by w.name, b.id`);
    await audit(pool, req.user, 'admission.list');
    res.json({ admissions: rows });
  });

  router.post('/', requireUser(pool, 'doctor'), json, async (req, res) => {
    const patient = await findPatient(pool, req.body?.patientId);
    const reason = text(req.body.reason, 'A reason for admission', { max: 500, required: true });
    const id = await inTransaction(pool, (client) => takeBed(client, req.body.bedId, async (bedId) => {
      const encounterId = await addRecord(client, 'encounter', patient.id, { type: 'IMP' });
      const { rows } = await client.query(
        'insert into admission (patient_id, encounter_id, bed_id, reason, admitted_by) values ($1, $2, $3, $4, $5) returning id',
        [patient.id, encounterId, bedId, reason, req.user.id]
      );
      await moved(client, rows[0].id, bedId, null, req.user);
      await audit(client, req.user, 'admission.admit', { id: rows[0].id, patient: patient.id });
      return rows[0].id;
    }));
    res.status(201).json({ id });
  });

  router.post('/:admissionId/transfer', json, async (req, res) => {
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    await inTransaction(pool, async (client) => {
      const admission = await current(client, req.params.admissionId);
      await takeBed(client, req.body.bedId, async (bedId) => {
        if (bedId === admission.bed_id) throw bad('The patient is already in that bed.');
        await client.query('update admission set bed_id = $2 where id = $1', [admission.id, bedId]);
        await moved(client, admission.id, bedId, reason, req.user);
      });
      await audit(client, req.user, 'admission.transfer', { id: admission.id });
    });
    res.json({ id: number(req.params.admissionId) });
  });
}

module.exports = { admissionRoutes, current };
