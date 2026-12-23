// Offers installed forms whose contexts match a code recorded for this patient. Nothing is opened or saved here.
const express = require('express');
const { isError } = require('../records/corrections');
const { findPatient } = require('../records/patients');
const { audit } = require('../auth/audit');
const { bad } = require('../records/values');
const { notInstalled } = require('./marketplace');

// diagnoses (complaints are recorded as these) and medicines
async function recordedCodes(db, patientId) {
  const { rows } = await db.query(
    `select json_content as r from diagnosis where patient_id = $1
     union all select json_content from medication where patient_id = $1`, [patientId]
  );
  const found = new Map();
  for (const { r } of rows.filter((x) => !isError(x.r))) {
    const concept = r.code || r.medicationCodeableConcept;
    for (const c of concept?.coding || []) found.set(`${c.system}|${c.code}`, concept.text || c.display || c.code);
  }
  return found;
}

// the highest version of each form, whatever order they arrived in, unless that one is retired
async function installedForms(db) {
  const { rows } = await db.query('select distinct on (form_id) form_id as "formId", version, status, title, body from form_definition order by form_id, string_to_array(version, \'.\')::numeric[] desc');
  return rows.filter((f) => f.status !== 'retired');
}

function offerRoutes(pool) {
  const router = express.Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const codes = await recordedCodes(pool, patient.id);
    const dismissed = new Set((await pool.query('select form_id from form_dismissal where patient_id = $1', [patient.id])).rows.map((r) => r.form_id));
    const offers = [];
    const candidates = [
      ...(await installedForms(pool)).map((f) => ({ ...f, contexts: JSON.parse(f.body).contexts, installed: true })),
      ...(await notInstalled(pool)).map((f) => ({ ...f, installed: false }))
    ];
    for (const { formId, version, title, contexts, installed } of candidates) {
      if (dismissed.has(formId)) continue;
      const because = contexts.map((c) => codes.get(`${c.system}|${c.code}`)).filter(Boolean);
      if (because.length) offers.push({ formId, version, title, because, installed });
    }
    res.json({ offers });
  });

  router.post('/:formId/dismiss', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { formId } = req.params;
    if (!(await pool.query('select 1 from form_definition where form_id = $1 union all select 1 from marketplace_form where form_id = $1', [formId])).rowCount) throw bad('No such form.', 404);
    await pool.query('insert into form_dismissal (patient_id, form_id, dismissed_by) values ($1, $2, $3) on conflict do nothing',
      [patient.id, formId, req.user.id]);
    await audit(pool, req.user, 'offer.dismiss', { patient: patient.id, formId });
    res.json({ dismissed: formId });
  });

  return router;
}

module.exports = { offerRoutes, installedForms, recordedCodes };
