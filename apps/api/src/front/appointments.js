// Doctors' weekly hours and the bookings made in them.
const express = require('express');
const { bad, date } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutesOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const number = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : 0);
// one lock for schedules and bookings, so two requests cannot both take a slot
const locked = (pool, work) => inTransaction(pool, async (client) => {
  await client.query("select pg_advisory_xact_lock(hashtext('emr-appointment'))");
  return work(client);
});

async function findDoctor(db, id) {
  const { rows } = await db.query("select id, username from app_user where id = $1 and role = 'doctor' and active", [number(id)]);
  if (!rows.length) throw bad('No such doctor.', 404);
  return rows[0];
}

// every slot of one doctor on one day, and whether it is taken
async function slots(db, doctorId, day) {
  const hours = await db.query(
    `select to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as "end", slot_minutes as minutes
     from doctor_schedule where doctor_id = $1 and weekday = extract(dow from $2::date) order by start_time`, [doctorId, day]
  );
  const taken = (await db.query(
    `select to_char(starts_at, 'HH24:MI') as time, minutes from appointment
     where doctor_id = $1 and status = 'booked' and starts_at::date = $2::date`, [doctorId, day]
  )).rows.map((a) => [minutesOf(a.time), minutesOf(a.time) + a.minutes]);
  return hours.rows.flatMap((h) => {
    const list = [];
    for (let m = minutesOf(h.start); m + h.minutes <= minutesOf(h.end); m += h.minutes) {
      list.push({ time: clock(m), minutes: h.minutes, free: !taken.some(([from, to]) => m < to && from < m + h.minutes) });
    }
    return list;
  });
}

async function book(pool, user, { patientId, doctorId, day, time }) {
  const on = date(day, 'Date', { future: true });
  if (!on || !TIME.test(String(time))) throw bad('Give a date and a time.');
  // a day of slack: the clinic may be hours from UTC
  if (Date.parse(on) < Date.now() - 2 * 86400000) throw bad('That day has passed.');
  return locked(pool, async (client) => {
    const patient = await findPatient(client, String(patientId));
    const doctor = await findDoctor(client, doctorId);
    const slot = (await slots(client, doctor.id, on)).find((s) => s.time === time);
    if (!slot) throw bad('The doctor has no slot at that time.');
    if (!slot.free) throw bad('That slot is already booked.', 409);
    const at = `${on} ${time}`;
    const other = await client.query(
      `select 1 from appointment where patient_id = $1 and status = 'booked'
       and starts_at < $2::timestamp + make_interval(mins => $3) and $2::timestamp < starts_at + make_interval(mins => minutes)`,
      [patient.id, at, slot.minutes]
    );
    if (other.rowCount) throw bad('This patient already has an appointment at that time.', 409);
    const { rows } = await client.query(
      'insert into appointment (patient_id, doctor_id, starts_at, minutes, created_by) values ($1, $2, $3, $4, $5) returning id',
      [patient.id, doctor.id, at, slot.minutes, user.id]
    );
    await audit(client, user, 'appointment.book', { id: rows[0].id, patient: patient.id });
    return { id: rows[0].id };
  });
}

function appointmentRoutes(pool) {
  const router = express.Router();
  router.use(express.json({ limit: '5kb' }));

  router.get('/doctors', async (_req, res) => {
    const { rows } = await pool.query("select id, username from app_user where role = 'doctor' and active order by username");
    res.json({ doctors: rows });
  });

  router.get('/doctors/:doctorId/schedule', async (req, res) => {
    const doctor = await findDoctor(pool, req.params.doctorId);
    const { rows } = await pool.query(
      `select id, weekday, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as "end", slot_minutes as "slotMinutes"
       from doctor_schedule where doctor_id = $1 order by weekday, start_time`, [doctor.id]
    );
    res.json({ schedule: rows });
  });

  // an admin sets anyone's hours; a doctor only their own
  const ownHours = [requireUser(pool, 'admin', 'doctor'), (req, _res, next) => {
    next(req.user.role === 'doctor' && number(req.params.doctorId) !== req.user.id ? bad('You can set only your own hours.', 403) : undefined);
  }];

  router.post('/doctors/:doctorId/schedule', ownHours, async (req, res) => {
    const { weekday, start, end, slotMinutes } = req.body || {};
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw bad('Weekday is 0 (Sunday) to 6.');
    if (!TIME.test(String(start)) || !TIME.test(String(end)) || end <= start) throw bad('Give a start and a later end.');
    if (!Number.isInteger(slotMinutes) || slotMinutes < 5 || slotMinutes > 120) throw bad('A slot is 5 to 120 minutes.');
    const added = await locked(pool, async (client) => {
      const doctor = await findDoctor(client, req.params.doctorId);
      const clash = await client.query(
        'select 1 from doctor_schedule where doctor_id = $1 and weekday = $2 and start_time < $4 and $3 < end_time', [doctor.id, weekday, start, end]
      );
      if (clash.rowCount) throw bad('These hours overlap hours already set.', 409);
      const { rows } = await client.query(
        'insert into doctor_schedule (doctor_id, weekday, start_time, end_time, slot_minutes) values ($1, $2, $3, $4, $5) returning id',
        [doctor.id, weekday, start, end, slotMinutes]
      );
      await audit(client, req.user, 'schedule.add', { id: rows[0].id, doctor: doctor.id });
      return rows[0];
    });
    res.status(201).json(added);
  });

  // bookings already made are kept
  router.post('/doctors/:doctorId/schedule/:id/remove', ownHours, async (req, res) => {
    const { rowCount } = await pool.query('delete from doctor_schedule where id = $1 and doctor_id = $2',
      [number(req.params.id), number(req.params.doctorId)]);
    if (!rowCount) throw bad('No such hours.', 404);
    await audit(pool, req.user, 'schedule.remove', { id: number(req.params.id) });
    res.json({ removed: number(req.params.id) });
  });

  router.get('/doctors/:doctorId/day/:day', async (req, res) => {
    const doctor = await findDoctor(pool, req.params.doctorId);
    const day = date(req.params.day, 'Date', { future: true });
    const booked = await pool.query(
      `select a.id, to_char(a.starts_at, 'HH24:MI') as time, a.minutes, i.mrn, i.name
       from appointment a join patient_identity i on i.patient_id = a.patient_id
       where a.doctor_id = $1 and a.status = 'booked' and a.starts_at::date = $2::date order by a.starts_at`, [doctor.id, day]
    );
    res.json({ slots: await slots(pool, doctor.id, day), appointments: booked.rows });
  });

  router.post('/', async (req, res) => {
    res.status(201).json(await book(pool, req.user, req.body || {}));
  });

  router.post('/:id/cancel', async (req, res) => {
    const id = number(req.params.id);
    const { rowCount } = await pool.query(
      "update appointment set status = 'cancelled', cancelled_by = $2, cancelled_at = now() where id = $1 and status = 'booked'", [id, req.user.id]
    );
    if (!rowCount) throw bad('No such booking.', 404);
    await audit(pool, req.user, 'appointment.cancel', { id });
    res.json({ cancelled: id });
  });

  return router;
}

module.exports = { appointmentRoutes };
