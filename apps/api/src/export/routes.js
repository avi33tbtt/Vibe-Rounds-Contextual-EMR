// A de-identified export of chosen patients. Every export is written to the audit log first.
const express = require('express');
const { bad } = require('../records/values');
const { isError } = require('../records/corrections');
const { audit } = require('../auth/audit');
const { readResources, toNdjson, toBundle } = require('./resources');
const { deidentify, loadContext } = require('./deidentify');

const list = (v) => (Array.isArray(v) ? v : []);

// null means everyone
async function choosePatients(db, body) {
  if (body.scope === 'all') return null;
  if (body.scope === 'selected') {
    const ids = list(body.patientIds).map(String);
    if (!ids.length || ids.length > 1000) throw bad('Choose from 1 to 1000 patients.');
    const { rows } = await db.query('select patient_id as id from patient where patient_id = any($1)', [ids]);
    if (rows.length !== new Set(ids).size) throw bad('A chosen patient does not exist.');
    return rows.map((r) => r.id);
  }
  if (body.scope === 'diagnosis') {
    const codes = list(body.codes).filter((c) => c?.system && c?.code);
    if (!codes.length || codes.length > 100) throw bad('Choose from 1 to 100 diagnosis codes.');
    const { rows } = await db.query(
      `select patient_id as id, json_content as resource from diagnosis
       where (code_system, code) in (select * from unnest($1::text[], $2::text[]))`,
      [codes.map((c) => String(c.system)), codes.map((c) => String(c.code))]
    );
    return [...new Set(rows.filter((r) => !isError(r.resource)).map((r) => r.id))];
  }
  throw bad('Scope is one of: all, diagnosis, selected.');
}

function exportRoutes(pool) {
  const router = express.Router();
  router.post('/', express.json({ limit: '100kb' }), async (req, res) => {
    const body = req.body || {};
    const format = body.format || 'ndjson';
    if (!['ndjson', 'bundle'].includes(format)) throw bad('Format is ndjson or bundle.');
    const ids = await choosePatients(pool, body);
    const resources = deidentify(await readResources(pool, ids), await loadContext(pool));
    if (!resources.length) throw bad('No patients match. Nothing was exported.');
    await audit(pool, req.user, 'export', {
      scope: body.scope, format, resources: resources.length,
      patients: resources.filter((r) => r.resourceType === 'Patient').length,
      ...(body.scope === 'diagnosis' && { codes: list(body.codes).map((c) => `${c.system}|${c.code}`) })
    });
    const stamp = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15);
    res.attachment(`emr-export-${stamp}.${format === 'ndjson' ? 'ndjson' : 'json'}`);
    res.send(format === 'ndjson' ? toNdjson(resources) : JSON.stringify(toBundle(resources)));
  });
  return router;
}

module.exports = { exportRoutes };
