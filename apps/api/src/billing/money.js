// Invoices, payments, refunds and the day close. All sums are done by the database.
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');

const METHODS = ['cash', 'card', 'transfer', 'insurance'];
const PAID = `coalesce((select sum(case when y.kind = 'payment' then y.amount else -y.amount end) from payment y where y.invoice_id = i.id), 0)`;
const INVOICE = `select i.id, i.patient_id as "patientId", i.lines, i.total::text as total, ${PAID}::text as paid, (i.total - ${PAID})::text as due,
  i.created_at as "createdAt", i.cancelled_at as "cancelledAt", i.cancel_reason as "cancelReason",
  coalesce((select json_agg(json_build_object('kind', y.kind, 'method', y.method, 'amount', y.amount::text, 'reason', y.reason, 'at', y.recorded_at) order by y.id)
    from payment y where y.invoice_id = i.id), '[]') as payments from invoice i`;

const amountOf = (value) => {
  const amount = String(value ?? '').trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount)) throw bad('An amount is a number with at most two decimals.');
  return amount;
};
// payments and the day close take turns, so a close includes exactly what it totals
const dayLock = (db) => db.query("select pg_advisory_xact_lock(hashtext('emr-day'))");

async function lockInvoice(db, id) {
  const found = await db.query('select id from invoice where id = $1 for update', [number(id)]);
  if (!found.rowCount) throw bad('No such invoice.', 404);
  return (await db.query(`${INVOICE} where i.id = $1`, [found.rows[0].id])).rows[0];
}

const EXPECTED = `select method, sum(case when kind = 'payment' then amount else -amount end)::text as amount
  from payment where day_close_id is null group by method order by method`;

function moneyRoutes(router, pool) {
  const desk = requireUser(pool, 'admin', 'frontdesk');
  const admin = requireUser(pool, 'admin');

  router.get('/patients/:id/invoices', desk, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    await audit(pool, req.user, 'invoice.list', { patient: patient.id });
    res.json({ invoices: (await pool.query(`${INVOICE} where i.patient_id = $1 order by i.id desc`, [patient.id])).rows });
  });

  router.post('/patients/:id/invoices', desk, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const id = await inTransaction(pool, async (client) => {
      const charges = (await client.query(
        'select id, description, amount::text as amount from charge where patient_id = $1 and invoice_id is null and voided_at is null order by id for update',
        [patient.id]
      )).rows;
      if (!charges.length) throw bad('There is nothing to invoice.', 409);
      const ids = charges.map((c) => c.id);
      const { rows } = await client.query(
        `insert into invoice (patient_id, lines, total, created_by)
         select $1, $2, sum(amount), $3 from charge where id = any($4) returning id`,
        [patient.id, JSON.stringify(charges), req.user.id, ids]
      );
      await client.query('update charge set invoice_id = $1 where id = any($2)', [rows[0].id, ids]);
      await audit(client, req.user, 'invoice.create', { id: rows[0].id, patient: patient.id });
      return rows[0].id;
    });
    res.status(201).json({ id });
  });

  router.post('/invoices/:invoiceId/cancel', admin, async (req, res) => {
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    await inTransaction(pool, async (client) => {
      const invoice = await lockInvoice(client, req.params.invoiceId);
      if (invoice.cancelledAt) throw bad('This invoice is already cancelled.', 409);
      if (Number(invoice.paid) !== 0) throw bad('Refund what was paid before cancelling.', 409);
      await client.query('update invoice set cancelled_by = $2, cancelled_at = now(), cancel_reason = $3 where id = $1', [invoice.id, req.user.id, reason]);
      // the lines stay on the cancelled invoice; the charges can be billed again
      await client.query('update charge set invoice_id = null where invoice_id = $1', [invoice.id]);
      await audit(client, req.user, 'invoice.cancel', { id: invoice.id });
    });
    res.json({ cancelled: number(req.params.invoiceId) });
  });

  const pay = (kind, guard) => router.post(`/invoices/:invoiceId/${kind}s`, guard, async (req, res) => {
    const { method } = req.body || {};
    if (!METHODS.includes(method)) throw bad(`A method is one of: ${METHODS.join(', ')}.`);
    const amount = amountOf(req.body.amount);
    const reason = text(req.body.reason, 'A reason', { max: 500, required: kind === 'refund' });
    await inTransaction(pool, async (client) => {
      await dayLock(client);
      const invoice = await lockInvoice(client, req.params.invoiceId);
      if (invoice.cancelledAt) throw bad('This invoice is cancelled.', 409);
      const limit = kind === 'payment' ? invoice.due : invoice.paid;
      if (Number(amount) === 0 || Number(amount) > Number(limit)) throw bad(`A ${kind} here is above 0 and at most ${limit}.`, 409);
      await client.query('insert into payment (invoice_id, kind, method, amount, reason, recorded_by) values ($1, $2, $3, $4, $5, $6)',
        [invoice.id, kind, method, amount, reason, req.user.id]);
      await audit(client, req.user, `invoice.${kind}`, { id: invoice.id, method });
    });
    res.status(201).json({ recorded: amount });
  });
  pay('payment', desk);
  pay('refund', admin);

  router.get('/day', desk, async (_req, res) => {
    const closes = (await pool.query(
      `select d.id, d.expected, d.counted_cash::text as "countedCash", d.difference::text as difference, d.note, u.username as "closedBy", d.closed_at as "closedAt"
       from day_close d join app_user u on u.id = d.closed_by order by d.id desc limit 30`
    )).rows;
    res.json({ open: (await pool.query(EXPECTED)).rows, closes });
  });

  router.post('/day/close', desk, async (req, res) => {
    const counted = amountOf(req.body?.countedCash);
    const note = text(req.body.note, 'A note', { max: 500 });
    const closed = await inTransaction(pool, async (client) => {
      await dayLock(client);
      const expected = (await client.query(EXPECTED)).rows;
      const cash = expected.find((e) => e.method === 'cash')?.amount || '0';
      const { difference } = (await client.query('select ($1::numeric - $2::numeric)::text as difference', [counted, cash])).rows[0];
      if (Number(difference) !== 0 && !note) throw bad(`Counted cash differs by ${difference}. Write a note.`, 409);
      const { rows } = await client.query(
        'insert into day_close (expected, counted_cash, difference, note, closed_by) values ($1, $2, $3, $4, $5) returning id',
        [JSON.stringify(expected), counted, difference, note, req.user.id]
      );
      await client.query('update payment set day_close_id = $1 where day_close_id is null', [rows[0].id]);
      await audit(client, req.user, 'day.close', { id: rows[0].id });
      return { id: rows[0].id, expected, difference };
    });
    res.status(201).json(closed);
  });
}

module.exports = { moneyRoutes };
