// Ward observations and the fluid chart. Totals are calculated from the entries each time, never stored.
const express = require('express');
const { bad, text } = require('../records/values');
const { inTransaction } = require('../records/routes');
const { addRecord } = require('../visits/routes');
const { VITALS } = require('../visits/vitals');
const { isError } = require('../records/corrections');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');
const { current } = require('./admissions');

async function find(db, id) {
  const { rows } = await db.query('select * from admission where id = $1', [number(id)]);
  if (!rows.length) throw bad('No such admission.', 404);
  return rows[0];
}

// every reading taken in this stay, newest first
async function observations(db, admission) {
  const { rows } = await db.query(
    `select code, value::float8 as value, unit, json_content as resource from observation
     where patient_id = $1 and json_content -> 'encounter' ->> 'reference' = $2 order by effective_date desc, id desc limit 500`,
    [admission.patient_id, `Encounter/${admission.encounter_id}`]
  );
  return rows.filter((r) => !isError(r.resource)).map((r) => ({
    label: r.resource.code?.text, value: r.value, unit: r.unit, at: r.resource.effectiveDateTime
  }));
}

function nursingRoutes(router, pool, env = process.env) {
  const json = express.json({ limit: '4kb' });
  const zone = env.EMR_TIME_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;

  router.get('/:admissionId/nursing', async (req, res) => {
    const admission = await find(pool, req.params.admissionId);
    const fluids = (await pool.query(
      `select f.id, f.direction, f.kind, f.ml, f.at, u.username as "recordedBy", f.strike_reason as "strikeReason",
         to_char(f.at at time zone $2, 'YYYY-MM-DD') as day
       from fluid_entry f join app_user u on u.id = f.recorded_by where f.admission_id = $1 order by f.at desc, f.id desc`,
      [admission.id, zone]
    )).rows;
    const totals = (await pool.query(
      `select to_char(at at time zone $2, 'YYYY-MM-DD') as day,
         coalesce(sum(ml) filter (where direction = 'in'), 0)::int as "in",
         coalesce(sum(ml) filter (where direction = 'out'), 0)::int as "out"
       from fluid_entry where admission_id = $1 and struck_at is null group by 1 order by 1 desc`,
      [admission.id, zone]
    )).rows.map((t) => ({ ...t, balance: t.in - t.out }));
    await audit(pool, req.user, 'nursing.read', { id: admission.id });
    res.json({ fluids, totals, observations: await observations(pool, admission), vitals: VITALS });
  });

  router.post('/:admissionId/observations', json, async (req, res) => {
    const given = req.body?.vitals || {};
    const readings = VITALS.flatMap((vital) => {
      const raw = String(given[vital.key] ?? '').trim();
      if (!raw) return [];
      const value = Number(raw);
      if (!Number.isFinite(value) || value < vital.min || value > vital.max) throw bad(`${vital.label} is ${vital.min} to ${vital.max} ${vital.unit}.`);
      return [{ vital, value }];
    });
    if (!readings.length) throw bad('Enter at least one reading.');
    await inTransaction(pool, async (client) => {
      const admission = await current(client, req.params.admissionId);
      const effective = new Date().toISOString();
      for (const { vital, value } of readings) {
        const loaded = await client.query('select 1 from concept where system = $1 and code = $2 and active', [vital.system, vital.code]);
        await addRecord(client, 'observation', admission.patient_id, {
          concept: loaded.rowCount ? { system: vital.system, code: vital.code } : { text: vital.label },
          value, unit: vital.unit, effective, encounterId: admission.encounter_id
        });
      }
      await audit(client, req.user, 'nursing.observations', { id: admission.id });
    });
    res.status(201).json({ recorded: readings.length });
  });

  router.post('/:admissionId/fluids', json, async (req, res) => {
    const { direction } = req.body || {};
    if (!['in', 'out'].includes(direction)) throw bad('Fluid goes in or out.');
    const kind = text(req.body.kind, 'What the fluid was', { max: 80, required: true });
    const ml = Number(req.body.ml);
    if (!Number.isInteger(ml) || ml < 1 || ml > 5000) throw bad('Volume is a whole number from 1 to 5000 mL.');
    await inTransaction(pool, async (client) => {
      const admission = await current(client, req.params.admissionId);
      await client.query('insert into fluid_entry (admission_id, direction, kind, ml, recorded_by) values ($1, $2, $3, $4, $5)',
        [admission.id, direction, kind, ml, req.user.id]);
      await audit(client, req.user, 'nursing.fluid', { id: admission.id });
    });
    res.status(201).json({ recorded: ml });
  });

  router.post('/:admissionId/fluids/:entryId/strike', json, async (req, res) => {
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    await inTransaction(pool, async (client) => {
      const admission = await current(client, req.params.admissionId);
      const done = await client.query(
        'update fluid_entry set struck_by = $3, struck_at = now(), strike_reason = $4 where id = $1 and admission_id = $2 and struck_at is null',
        [number(req.params.entryId), admission.id, req.user.id, reason]
      );
      if (!done.rowCount) throw bad('No such entry.', 404);
      await audit(client, req.user, 'nursing.fluid.strike', { id: admission.id });
    });
    res.json({ struck: number(req.params.entryId) });
  });
}

module.exports = { nursingRoutes };
