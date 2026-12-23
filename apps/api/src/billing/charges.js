// The price list, and charges made from a patient's orders.
const express = require('express');
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');
const { moneyRoutes } = require('./money');
const { claimRoutes } = require('./claims');

// by code when both have one, otherwise by the name as written
const MATCH = `p.active and ((o.code is not null and p.system = o.system and p.code = o.code) or (p.code is null and lower(p.name) = lower(o.display)))`;

async function makeCharges(db, user, patientId) {
  await db.query(
    `update charge c set voided_at = now(), void_reason = 'order cancelled' from clinical_order o
     where o.id = c.order_id and c.patient_id = $1 and o.status = 'cancelled' and c.voided_at is null and c.invoice_id is null`, [patientId]
  );
  // a coded price wins over a name; the unique order_id makes a repeat harmless
  const added = await db.query(
    `insert into charge (patient_id, order_id, price_item_id, description, amount, created_by)
     select distinct on (o.id) o.patient_id, o.id, p.id, o.display, p.price, $2 from clinical_order o join price_item p on ${MATCH}
     where o.patient_id = $1 and o.status <> 'cancelled' order by o.id, (p.code is null)
     on conflict (order_id) do nothing returning id`, [patientId, user.id]
  );
  return added.rowCount;
}

async function account(db, patientId) {
  const charges = (await db.query(
    `select id, order_id as "orderId", description, amount::text as amount, created_at as "createdAt", voided_at as "voidedAt", void_reason as "voidReason"
     from charge where patient_id = $1 order by id`, [patientId]
  )).rows;
  const unpriced = (await db.query(
    `select o.id, o.display from clinical_order o where o.patient_id = $1 and o.status <> 'cancelled'
     and not exists (select 1 from charge c where c.order_id = o.id) and not exists (select 1 from price_item p where ${MATCH}) order by o.id`, [patientId]
  )).rows;
  const total = (await db.query('select coalesce(sum(amount), 0)::text as total from charge where patient_id = $1 and voided_at is null', [patientId])).rows[0].total;
  return { charges, unpriced, total };
}

function billingRoutes(pool, env) {
  const router = express.Router();
  router.use(express.json({ limit: '4kb' }));
  const admin = requireUser(pool, 'admin');
  const desk = requireUser(pool, 'admin', 'frontdesk');

  router.get('/prices', async (_req, res) => {
    const { rows } = await pool.query('select id, name, system, code, price::text as price from price_item where active order by name');
    res.json({ prices: rows });
  });

  router.post('/prices', admin, async (req, res) => {
    const name = text(req.body?.name, 'A name', { max: 200, required: true });
    const price = String(req.body.price ?? '').trim();
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(price)) throw bad('A price is 0 or more, with at most two decimals.');
    const system = text(req.body.system, 'Code system', { max: 200 });
    const code = text(req.body.code, 'Code', { max: 50 });
    if (Boolean(system) !== Boolean(code)) throw bad('Give both the code system and the code, or neither.');
    if (code) {
      const known = await pool.query('select 1 from concept where system = $1 and code = $2 and active', [system, code]);
      if (!known.rowCount) throw bad('That code is not in the terminology.');
    }
    const { rows } = await pool.query(
      'insert into price_item (name, system, code, price) values ($1, $2, $3, $4) on conflict do nothing returning id', [name, system, code, price]
    );
    if (!rows.length) throw bad('There is already a price for that name or code.', 409);
    await audit(pool, req.user, 'price.add', { id: rows[0].id });
    res.status(201).json({ id: rows[0].id });
  });

  // a changed price is a new entry, so charges already made keep theirs
  router.post('/prices/:priceId/retire', admin, async (req, res) => {
    const id = number(req.params.priceId);
    const { rowCount } = await pool.query('update price_item set active = false where id = $1 and active', [id]);
    if (!rowCount) throw bad('No such price.', 404);
    await audit(pool, req.user, 'price.retire', { id });
    res.json({ retired: id });
  });

  router.get('/patients/:id', desk, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    await audit(pool, req.user, 'charge.list', { patient: patient.id });
    res.json(await account(pool, patient.id));
  });

  router.post('/patients/:id/charges', desk, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const added = await inTransaction(pool, async (client) => {
      const count = await makeCharges(client, req.user, patient.id);
      await audit(client, req.user, 'charge.make', { patient: patient.id, added: count });
      return count;
    });
    res.json({ added, ...(await account(pool, patient.id)) });
  });

  moneyRoutes(router, pool);
  claimRoutes(router, pool, env);

  return router;
}

module.exports = { billingRoutes };
