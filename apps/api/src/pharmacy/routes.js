// Stock by batch and expiry, and dispensing against a prescription. The earliest expiry goes out first.
const express = require('express');
const { bad, text, date } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');

const count = (value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 100000) throw bad('A quantity is a whole number from 1 to 100000.');
  return n;
};
const move = (db, user, batchId, delta, kind, extra = {}) => db.query(
  'insert into stock_movement (batch_id, delta, kind, prescription_id, line, reason, user_id) values ($1, $2, $3, $4, $5, $6, $7)',
  [batchId, delta, kind, extra.prescriptionId ?? null, extra.line ?? null, extra.reason ?? null, user.id]
);

function pharmacyRoutes(pool, env = process.env) {
  const router = express.Router();
  router.use(express.json({ limit: '4kb' }));
  const admin = requireUser(pool, 'admin');
  const zone = env.EMR_TIME_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = '(now() at time zone $1)::date';

  router.get('/stock', async (_req, res) => {
    const { rows } = await pool.query(
      `select id, medicine, code, batch_no as "batchNo", to_char(expiry, 'YYYY-MM-DD') as expiry, remaining, expiry < ${today} as expired
       from stock_batch where remaining > 0 order by medicine, stock_batch.expiry, id`, [zone]
    );
    res.json({ batches: rows });
  });

  router.post('/stock', admin, async (req, res) => {
    const medicine = text(req.body?.medicine, 'A medicine', { max: 200, required: true });
    const batchNo = text(req.body.batchNo, 'A batch number', { max: 60, required: true });
    const expiry = date(req.body.expiry, 'Expiry', { future: true });
    const quantity = count(req.body.quantity);
    const system = text(req.body.system, 'Code system', { max: 200 });
    const code = text(req.body.code, 'Code', { max: 50 });
    if (Boolean(system) !== Boolean(code)) throw bad('Give both the code system and the code, or neither.');
    if (!expiry) throw bad('Give the expiry date.');
    const id = await inTransaction(pool, async (client) => {
      const past = await client.query(`select $2::date < ${today} as past`, [zone, expiry]);
      if (past.rows[0].past) throw bad('This batch has already expired.', 409);
      // more of a batch already held is added to it, only if the expiry agrees
      const { rows } = await client.query(
        `insert into stock_batch (medicine, system, code, batch_no, expiry, remaining) values ($1, $2, $3, $4, $5, $6)
         on conflict (medicine, batch_no) do update set remaining = stock_batch.remaining + excluded.remaining
           where stock_batch.expiry = excluded.expiry returning id`,
        [medicine, system, code, batchNo, expiry, quantity]
      );
      if (!rows.length) throw bad('This batch is held with another expiry date.', 409);
      await move(client, req.user, rows[0].id, quantity, 'receive');
      await audit(client, req.user, 'stock.receive', { id: rows[0].id, quantity });
      return rows[0].id;
    });
    res.status(201).json({ id });
  });

  // damaged, counted short or thrown away
  router.post('/stock/:batchId/remove', admin, async (req, res) => {
    const quantity = count(req.body?.quantity);
    const reason = text(req.body.reason, 'A reason', { max: 500, required: true });
    const id = number(req.params.batchId);
    await inTransaction(pool, async (client) => {
      const done = await client.query('update stock_batch set remaining = remaining - $2 where id = $1 and remaining >= $2', [id, quantity]);
      if (!done.rowCount) throw bad('That much is not in this batch.', 409);
      await move(client, req.user, id, -quantity, 'adjust', { reason });
      await audit(client, req.user, 'stock.remove', { id, quantity });
    });
    res.json({ removed: quantity });
  });

  router.get('/patients/:id/prescriptions', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { rows } = await pool.query(
      `select p.id, p.items, coalesce((select json_agg(json_build_object('line', m.line, 'quantity', -m.delta, 'batchNo', b.batch_no, 'at', m.at) order by m.id)
          from stock_movement m join stock_batch b on b.id = m.batch_id where m.prescription_id = p.id), '[]') as dispensed
       from prescription p where p.patient_id = $1 and p.cancelled_at is null order by p.id desc limit 20`, [patient.id]
    );
    await audit(pool, req.user, 'dispense.list', { patient: patient.id });
    res.json({ prescriptions: rows.map((p) => ({ ...p, items: p.items.map((i) => ({ medicine: i.medicine, text: i.text })) })) });
  });

  router.post('/prescriptions/:prescriptionId/dispense', async (req, res) => {
    const quantity = count(req.body?.quantity);
    const reason = text(req.body.reason, 'A reason', { max: 500 });
    const line = Number(req.body.line);
    const used = await inTransaction(pool, async (client) => {
      const rx = (await client.query('select * from prescription where id = $1 for share', [number(req.params.prescriptionId)])).rows[0];
      if (!rx) throw bad('No such prescription.', 404);
      if (rx.cancelled_at) throw bad('This prescription is cancelled.', 409);
      await findPatient(client, rx.patient_id);
      const item = Number.isInteger(line) ? rx.items[line] : undefined;
      if (!item) throw bad('Choose a medicine on the prescription.', 404);
      // two people dispensing the same line wait for each other
      await client.query("select pg_advisory_xact_lock(hashtext('emr-dispense-' || $1))", [`${rx.id}-${line}`]);
      const before = await client.query('select 1 from stock_movement where prescription_id = $1 and line = $2', [rx.id, line]);
      if (before.rowCount && !reason) throw bad('This line was already dispensed. Give a reason to dispense again.', 409);
      // the same code, or the same name when either side has none
      const { rows: batches } = await client.query(
        `select id, batch_no, remaining from stock_batch
         where remaining > 0 and expiry >= ${today}
           and case when code is not null and $3::text is not null then system = $2 and code = $3 else lower(medicine) = lower($4) end
         order by expiry, id for update`, [zone, item.system, item.code, item.medicine]
      );
      const held = batches.reduce((sum, b) => sum + b.remaining, 0);
      if (held < quantity) throw bad(`Not enough unexpired stock: ${held} held.`, 409);
      const taken = [];
      let left = quantity;
      for (const batch of batches) {
        if (!left) break;
        const take = Math.min(left, batch.remaining);
        await client.query('update stock_batch set remaining = remaining - $2 where id = $1', [batch.id, take]);
        await move(client, req.user, batch.id, -take, 'dispense', { prescriptionId: rx.id, line, reason });
        taken.push({ batchNo: batch.batch_no, quantity: take });
        left -= take;
      }
      await audit(client, req.user, 'dispense', { prescription: rx.id, line, quantity });
      return taken;
    });
    res.status(201).json({ batches: used });
  });

  return router;
}

module.exports = { pharmacyRoutes };
