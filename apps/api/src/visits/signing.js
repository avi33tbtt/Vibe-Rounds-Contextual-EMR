// Signing closes a visit. After that its text changes only by amendment, and every signed version is kept.
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { audit } = require('../auth/audit');
const { TEXT, readText } = require('./text');

// what the doctor saw when signing: the text, the vitals and the problems added in this visit
async function keepVersion(db, user, patientId, visitId, version, reason, vitals) {
  const note = (await db.query(`select ${TEXT.join(', ')} from visit_note where encounter_id = $1`, [visitId])).rows[0];
  const problems = (await db.query(
    `select json_content -> 'code' ->> 'text' as name from diagnosis where patient_id = $1
     and json_content -> 'encounter' ->> 'reference' = $2
     and coalesce(json_content -> 'verificationStatus' -> 'coding' -> 0 ->> 'code', '') <> 'entered-in-error' order by id`,
    [patientId, `Encounter/${visitId}`]
  )).rows.map((r) => r.name);
  const values = Object.fromEntries(Object.entries(vitals).map(([key, v]) => [key, v.value]));
  await db.query('insert into visit_note_version (encounter_id, version, content, reason, signed_by) values ($1, $2, $3, $4, $5)',
    [visitId, version, { ...note, vitals: values, problems }, reason, user.id]);
  await db.query('update visit_note set signed_version = $2 where encounter_id = $1', [visitId, version]);
}

function signingRoutes(router, pool, doctor, { findVisit, visitVitals }) {
  router.post('/:visitId/sign', doctor, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    await inTransaction(pool, async (client) => {
      const visit = await findVisit(client, patient.id, req.params.visitId, 'for update of n');
      if (visit.signedVersion) throw bad('This visit is already signed.', 409);
      const vitals = await visitVitals(client, patient.id, visit.id);
      if (!TEXT.some((name) => visit[name]) && !Object.keys(vitals).length) throw bad('There is nothing to sign yet.');
      const end = new Date().toISOString();
      await client.query(
        `update encounter set end_date = $2, imported_at = now(), json_content = jsonb_set(
           jsonb_set(json_content, '{status}', '"finished"'), '{period,end}', to_jsonb($3::text)) where fhir_resource_id = $1`,
        [visit.id, end, end]
      );
      await keepVersion(client, req.user, patient.id, visit.id, 1, null, vitals);
      await audit(client, req.user, 'visit.sign', { id: visit.id });
    });
    res.json({ visit: await findVisit(pool, patient.id, req.params.visitId) });
  });

  // version is the one the doctor was reading, so two amendments cannot overwrite each other unseen
  router.post('/:visitId/amend', doctor, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    const values = readText(req.body);
    await inTransaction(pool, async (client) => {
      const visit = await findVisit(client, patient.id, req.params.visitId, 'for update of n');
      if (!visit.signedVersion) throw bad('Only a signed visit is amended.', 409);
      if (req.body.version !== visit.signedVersion) throw bad('The visit was amended meanwhile. Open it again.', 409);
      if (TEXT.every((name, i) => visit[name] === values[i])) throw bad('Nothing was changed.');
      await client.query(
        `update visit_note set ${TEXT.map((name, i) => `${name} = $${i + 3}`).join(', ')}, updated_by = $2, updated_at = now() where encounter_id = $1`,
        [visit.id, req.user.id, ...values]
      );
      await keepVersion(client, req.user, patient.id, visit.id, visit.signedVersion + 1, reason, await visitVitals(client, patient.id, visit.id));
      await audit(client, req.user, 'visit.amend', { id: visit.id });
    });
    res.json({ visit: await findVisit(pool, patient.id, req.params.visitId) });
  });

  router.get('/:visitId/versions', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const visit = await findVisit(pool, patient.id, req.params.visitId);
    const { rows } = await pool.query(
      `select v.version, v.content, v.reason, u.username as "signedBy", v.signed_at as "signedAt"
       from visit_note_version v join app_user u on u.id = v.signed_by where v.encounter_id = $1 order by v.version`, [visit.id]
    );
    res.json({ versions: rows });
  });
}

module.exports = { signingRoutes };
