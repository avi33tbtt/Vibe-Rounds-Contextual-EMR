// Referrals and medical certificates: the doctor's words, kept as written and printed from the stored copy.
const express = require('express');
const { facilityName } = require('../admin/areas');
const { bad, text, date } = require('../records/values');
const { findPatient } = require('../records/patients');
const { isError } = require('../records/corrections');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');

// what a referral carries from the record, as it stood when written
async function summaryOf(db, patientId) {
  const read = async (table) => (await db.query(`select json_content as r from ${table} where patient_id = $1 order by id`, [patientId]))
    .rows.map((x) => x.r).filter((r) => !isError(r));
  const name = (r) => (r.code || r.medicationCodeableConcept)?.text;
  return {
    problems: (await read('diagnosis')).map(name),
    medicines: (await read('medication')).map((r) => [name(r), r.dosage?.[0]?.text].filter(Boolean).join(': ')),
    allergies: (await read('allergy')).map(name)
  };
}

async function readContent(db, patientId, body) {
  if (body.kind === 'referral') {
    return {
      to: text(body.to, 'Who it is to', { max: 200, required: true }),
      reason: text(body.reason, 'The reason', { max: 3000, required: true }),
      ...(await summaryOf(db, patientId))
    };
  }
  if (body.kind === 'certificate') {
    const statement = text(body.statement, 'The statement', { max: 3000, required: true });
    const from = date(body.from, 'From', { future: true });
    const to = date(body.to, 'To', { future: true });
    if (to && (!from || to < from)) throw bad('The last day needs a first day before it.');
    return { statement, from, to };
  }
  throw bad('A letter is a referral or a certificate.');
}

const SELECT = `select l.id, l.kind, l.content, u.username as "writtenBy", l.written_at as "writtenAt",
  l.cancelled_at as "cancelledAt", l.cancel_reason as "cancelReason" from letter l join app_user u on u.id = l.written_by`;

function letterRoutes(pool, env = process.env) {
  const router = express.Router({ mergeParams: true });
  router.use(express.json({ limit: '20kb' }));
  const doctor = requireUser(pool, 'doctor');
  const find = async (patientId, id) => {
    const { rows } = await pool.query(`${SELECT} where l.id = $1 and l.patient_id = $2`, [/^\d{1,9}$/.test(id) ? Number(id) : 0, patientId]);
    if (!rows.length) throw bad('No such letter.', 404);
    return rows[0];
  };

  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    res.json({ letters: (await pool.query(`${SELECT} where l.patient_id = $1 order by l.id desc`, [patient.id])).rows });
  });

  router.post('/', doctor, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const content = await readContent(pool, patient.id, req.body || {});
    const { rows } = await pool.query('insert into letter (patient_id, kind, content, written_by) values ($1, $2, $3, $4) returning id',
      [patient.id, req.body.kind, content, req.user.id]);
    await audit(pool, req.user, 'letter.write', { id: rows[0].id, patient: patient.id });
    res.status(201).json({ letter: await find(patient.id, String(rows[0].id)) });
  });

  router.get('/:letterId/print', async (req, res) => {
    const { id, mrn, name, gender, birthDate, birthEstimated } = await findPatient(pool, req.params.id);
    const letter = await find(id, req.params.letterId);
    if (letter.cancelledAt) throw bad('A cancelled letter is not printed.', 409);
    await audit(pool, req.user, 'letter.print', { id: letter.id });
    res.json({
      facility: await facilityName(pool, env),
      patient: { mrn, name, gender, born: birthEstimated ? `about ${birthDate.slice(0, 4)}` : birthDate },
      letter
    });
  });

  router.post('/:letterId/cancel', doctor, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    const letter = await find(patient.id, req.params.letterId);
    const { rowCount } = await pool.query(
      'update letter set cancelled_by = $2, cancelled_at = now(), cancel_reason = $3 where id = $1 and cancelled_at is null',
      [letter.id, req.user.id, reason]
    );
    if (!rowCount) throw bad('This letter is already cancelled.', 409);
    await audit(pool, req.user, 'letter.cancel', { id: letter.id });
    res.json({ letter: await find(patient.id, req.params.letterId) });
  });

  return router;
}

module.exports = { letterRoutes };
