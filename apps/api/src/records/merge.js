// Moves one patient's records to another and remembers each row, so it can be undone.
const express = require('express');
const { bad, text } = require('./values');
const { audit } = require('../auth/audit');

// table -> its key column. Table names here are fixed text, never request text.
const CLINICAL = ['encounter', 'observation', 'diagnosis', 'procedure', 'immunization', 'medication', 'allergy'];
const MOVES = { ...Object.fromEntries(CLINICAL.map((t) => [t, 'fhir_resource_id'])), form_response: 'id', assignment: 'id', patient_entry: 'entry_id', appointment: 'id', queue_token: 'id', visit_note: 'id', prescription: 'id', attachment: 'id', letter: 'id', clinical_order: 'id', admission: 'id', charge: 'id', invoice: 'id', policy: 'id' };

async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select pg_advisory_xact_lock(hashtext('emr-merge'))");
    await client.query("set local emr.merge = 'on'");
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}

// gives the listed rows to another patient, in the columns and in the FHIR reference
async function move(client, table, ids, from, to) {
  if (!ids.length) return;
  const resource = CLINICAL.includes(table)
    ? `, json_content = case when json_content ? 'patient' then jsonb_set(json_content, '{patient,reference}', to_jsonb('Patient/' || $1::text))
         else jsonb_set(json_content, '{subject,reference}', to_jsonb('Patient/' || $1::text)) end` : '';
  await client.query(`update ${table} set patient_id = $1::text${resource} where patient_id = $2 and ${MOVES[table]}::text = any($3)`, [to, from, ids]);
}

async function merge(pool, user, { sourceId, targetId, reason }) {
  const why = text(reason, 'A reason', { max: 500, required: true });
  if (!sourceId || !targetId || sourceId === targetId) throw bad('Choose two different patients.');
  return transaction(pool, async (client) => {
    const { rows } = await client.query(
      'select patient_id, merged_into from patient_identity where patient_id = any($1) for update', [[sourceId, targetId]]
    );
    if (rows.length !== 2) throw bad('No such patient.', 404);
    if (rows.some((r) => r.merged_into)) throw bad('One of these records is already merged away.', 409);
    const clash = await client.query(
      'select 1 from patient_entry a join patient_entry b using (entry_id) where a.patient_id = $1 and b.patient_id = $2', [sourceId, targetId]
    );
    if (clash.rowCount) throw bad('Both records hold a patient entry with the same id. Nothing was merged.', 409);

    const inBeds = await client.query('select 1 from admission where patient_id = any($1) and discharged_at is null', [[sourceId, targetId]]);
    if (inBeds.rowCount > 1) throw bad('Both records are admitted. Discharge one first. Nothing was merged.', 409);

    // the same field asked of both: the source's request is stopped, and started again by an undo
    const stopped = (await client.query(
      `update assignment s set stopped_at = now(), stopped_by = $3 where s.patient_id = $1 and s.stopped_at is null and exists (
         select 1 from assignment t where t.patient_id = $2 and t.stopped_at is null
           and t.form_definition_id = s.form_definition_id and t.field_id = s.field_id) returning s.id`,
      [sourceId, targetId, user.id]
    )).rows.map((r) => r.id);

    const moved = { stopped };
    for (const [table, key] of Object.entries(MOVES)) {
      moved[table] = (await client.query(`select ${key}::text as id from ${table} where patient_id = $1`, [sourceId])).rows.map((r) => r.id);
      await move(client, table, moved[table], sourceId, targetId);
    }
    // the old record can no longer be signed in to
    await client.query('delete from patient_session where patient_id = $1', [sourceId]);
    await client.query('delete from patient_invite where patient_id = $1 and used_at is null', [sourceId]);
    await client.query('update patient_identity set merged_into = $2 where patient_id = $1', [sourceId, targetId]);
    const added = await client.query(
      'insert into patient_merge (source_id, target_id, reason, moved, merged_by) values ($1, $2, $3, $4, $5) returning id',
      [sourceId, targetId, why, moved, user.id]
    );
    await audit(client, user, 'patient.merge', { merge: added.rows[0].id, source: sourceId, target: targetId });
    return { id: added.rows[0].id };
  });
}

// only rows the merge moved go back; what was recorded on the kept patient since stays there
async function undo(pool, user, id) {
  return transaction(pool, async (client) => {
    const found = (await client.query('select * from patient_merge where id = $1 and undone_at is null for update', [id])).rows[0];
    if (!found) throw bad('No such merge to undo.', 404);
    const { source_id: source, target_id: target, moved } = found;
    const later = await client.query(
      'select 1 from patient_merge where id > $1 and undone_at is null and (source_id = any($2) or target_id = any($2))', [id, [source, target]]
    );
    if (later.rowCount) throw bad('A later merge involves one of these patients. Undo that one first.', 409);
    const inBeds = await client.query('select 1 from admission where discharged_at is null and (id::text = any($1) or patient_id = $2)',
      [moved.admission || [], source]);
    if (inBeds.rowCount > 1) throw bad('Undoing would leave one patient in two beds. Discharge one first.', 409);
    for (const table of Object.keys(MOVES)) await move(client, table, moved[table] || [], target, source);
    await client.query('update assignment set stopped_at = null, stopped_by = null where id = any($1)', [moved.stopped]);
    await client.query('update patient_identity set merged_into = null where patient_id = $1', [source]);
    await client.query('update patient_merge set undone_at = now(), undone_by = $2 where id = $1', [id, user.id]);
    await audit(client, user, 'patient.merge.undo', { merge: found.id, source, target });
    return { undone: found.id };
  });
}

function mergeRoutes(pool) {
  const router = express.Router();
  router.get('/', async (_req, res) => {
    const { rows } = await pool.query(
      `select m.id, s.mrn as "sourceMrn", s.name as "sourceName", t.mrn as "targetMrn", t.name as "targetName",
         m.reason, u.username as "mergedBy", m.merged_at as "mergedAt", m.undone_at as "undoneAt"
       from patient_merge m join patient_identity s on s.patient_id = m.source_id
         join patient_identity t on t.patient_id = m.target_id join app_user u on u.id = m.merged_by order by m.id desc limit 100`
    );
    res.json({ merges: rows });
  });
  router.post('/', express.json({ limit: '2kb' }), async (req, res) => {
    res.status(201).json(await merge(pool, req.user, req.body || {}));
  });
  router.post('/:mergeId/undo', async (req, res) => {
    const id = /^\d{1,9}$/.test(req.params.mergeId) ? Number(req.params.mergeId) : 0;
    res.json(await undo(pool, req.user, id));
  });
  return router;
}

module.exports = { mergeRoutes };
