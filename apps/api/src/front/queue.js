// Walk-in tokens and the day's queue: waiting, then with the doctor, then done. "left" is someone who went away.
const express = require('express');
const { bad } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { audit } = require('../auth/audit');

// status now -> statuses it may move to
const MOVES = { waiting: ['with_doctor', 'left'], with_doctor: ['done', 'waiting'], done: [], left: [] };
const number = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : 0);

// the server's own calendar day, so the clinic sets TZ on the server
const today = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

const locked = (pool, work) => inTransaction(pool, async (client) => {
  await client.query("select pg_advisory_xact_lock(hashtext('emr-queue'))");
  return work(client);
});

async function issue(pool, user, { patientId, doctorId }) {
  const day = today();
  return locked(pool, async (client) => {
    const patient = await findPatient(client, String(patientId));
    let doctor = null;
    if (doctorId !== undefined && doctorId !== null && doctorId !== '') {
      const found = await client.query("select id from app_user where id = $1 and role = 'doctor' and active", [number(doctorId)]);
      if (!found.rowCount) throw bad('No such doctor.', 404);
      doctor = found.rows[0].id;
    }
    const open = await client.query(
      "select number from queue_token where day = $1 and patient_id = $2 and status in ('waiting', 'with_doctor')", [day, patient.id]
    );
    if (open.rowCount) throw bad(`This patient already holds token ${open.rows[0].number}.`, 409);
    const { rows } = await client.query(
      `insert into queue_token (day, number, patient_id, doctor_id, created_by)
       select $1::date, coalesce(max(number), 0) + 1, $2, $3, $4 from queue_token where day = $1::date returning id, number`,
      [day, patient.id, doctor, user.id]
    );
    await audit(client, user, 'queue.token', { id: rows[0].id, patient: patient.id });
    return rows[0];
  });
}

async function setStatus(pool, user, id, status) {
  return locked(pool, async (client) => {
    const token = (await client.query('select status from queue_token where id = $1 and day = $2', [id, today()])).rows[0];
    if (!token) throw bad('No such token today.', 404);
    if (!Object.hasOwn(MOVES, status) || !MOVES[token.status].includes(status)) {
      throw bad(`A token that is ${token.status.replace('_', ' ')} cannot be moved there.`, 409);
    }
    await client.query(
      `update queue_token set status = $2,
         called_at = case when $2 = 'with_doctor' then now() when $2 = 'waiting' then null else called_at end,
         closed_at = case when $2 in ('done', 'left') then now() else null end
       where id = $1`, [id, status]
    );
    await audit(client, user, 'queue.status', { id, status });
    return { id, status };
  });
}

function queueRoutes(pool) {
  const router = express.Router();
  router.use(express.json({ limit: '2kb' }));

  router.get('/', async (_req, res) => {
    const day = today();
    const { rows } = await pool.query(
      `select q.id, q.number, q.status, q.patient_id as "patientId", i.mrn, i.name, q.doctor_id as "doctorId", u.username as doctor,
         q.created_at as "arrivedAt"
       from queue_token q join patient_identity i on i.patient_id = q.patient_id left join app_user u on u.id = q.doctor_id
       where q.day = $1 order by q.number`, [day]
    );
    res.json({ day, tokens: rows });
  });

  router.post('/', async (req, res) => {
    res.status(201).json(await issue(pool, req.user, req.body || {}));
  });

  router.post('/:id/status', async (req, res) => {
    res.json(await setStatus(pool, req.user, number(req.params.id), req.body?.status));
  });

  return router;
}

module.exports = { queueRoutes, today };
