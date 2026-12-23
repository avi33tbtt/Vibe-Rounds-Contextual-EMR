// Entry and verification. An unverified result is marked as such and is not yet part of the record.
const express = require('express');
const { bad } = require('../records/values');
const { inTransaction } = require('../records/routes');
const { addRecord } = require('../visits/routes');
const { requireUser } = require('../auth/routes');
const { number, lockOrder, moveOrder } = require('./state');
const { readResult } = require('./ranges');

const CODES = { low: 'L', high: 'H', normal: 'N', 'critical-low': 'LL', 'critical-high': 'HH' };

async function currentResult(db, orderId) {
  return (await db.query('select * from order_result where order_id = $1 and rejected_at is null', [orderId])).rows[0];
}

async function record(db, order, result) {
  const collected = (await db.query(
    "select at from order_event where order_id = $1 and status = 'collected' order by id desc limit 1", [order.id]
  )).rows[0];
  const id = await addRecord(db, 'observation', order.patient_id, {
    concept: order.code ? { system: order.system, code: order.code } : { text: order.display },
    value: result.value === null ? result.value_text : Number(result.value), unit: result.unit,
    effective: collected?.at.toISOString(), encounterId: order.encounter_id
  });
  const extra = {
    ...(result.flag && { interpretation: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: CODES[result.flag] }] }] }),
    ...((result.low !== null || result.high !== null) && {
      referenceRange: [{
        ...(result.low !== null && { low: { value: Number(result.low), unit: result.unit } }),
        ...(result.high !== null && { high: { value: Number(result.high), unit: result.unit } }),
        text: result.range_source
      }]
    })
  };
  await db.query('update observation set json_content = json_content || $2::jsonb where fhir_resource_id = $1', [id, JSON.stringify(extra)]);
  return id;
}

function resultRoutes(router, pool) {
  const doctor = requireUser(pool, 'doctor');
  const json = express.json({ limit: '4kb' });

  router.post('/:orderId/result', json, async (req, res) => {
    const saved = await inTransaction(pool, async (client) => {
      const order = await lockOrder(client, req.params.orderId, 'lab');
      const r = readResult(order, req.body);
      await moveOrder(client, req.user, order, ['received'], 'resulted', null);
      const added = await client.query(
        `insert into order_result (order_id, value, value_text, unit, low, high, critical_low, critical_high, flag, range_source, entered_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
        [order.id, r.value, r.valueText, r.unit, r.low, r.high, r.criticalLow, r.criticalHigh, r.flag, r.source, req.user.id]
      );
      if (r.flag?.startsWith('critical')) await client.query('insert into critical_alert (result_id) values ($1)', [added.rows[0].id]);
      return r;
    });
    res.status(201).json({ flag: saved.flag, final: false });
  });

  router.post('/:orderId/verify', doctor, async (req, res) => {
    await inTransaction(pool, async (client) => {
      const order = await lockOrder(client, req.params.orderId, 'lab');
      await moveOrder(client, req.user, order, ['resulted'], 'verified', null);
      const result = await currentResult(client, order.id);
      if (!result) throw bad('There is no result to verify.', 409);
      const observation = await record(client, order, result);
      await client.query('update order_result set verified_by = $2, verified_at = now(), observation_id = $3 where id = $1',
        [result.id, req.user.id, observation]);
    });
    res.json({ id: number(req.params.orderId), final: true });
  });

  router.post('/:orderId/send-back', doctor, json, async (req, res) => {
    const reason = String(req.body?.detail ?? '').trim().slice(0, 500);
    if (!reason) throw bad('A reason is required.');
    await inTransaction(pool, async (client) => {
      const order = await lockOrder(client, req.params.orderId, 'lab');
      await moveOrder(client, req.user, order, ['resulted'], 'received', reason);
      await client.query('update order_result set rejected_by = $2, rejected_at = now() where order_id = $1 and rejected_at is null',
        [order.id, req.user.id]);
    });
    res.json({ id: number(req.params.orderId), status: 'received' });
  });
}

module.exports = { resultRoutes, currentResult };
