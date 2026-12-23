// A form file is data only. It is checked, then stored exactly as received.
const crypto = require('node:crypto');
const { validateForm } = require('@emr/core');
const { bad } = require('../records/values');
const { audit } = require('../auth/audit');

const COLUMNS = 'form_id as "formId", version, status, title, checksum, imported_at as "importedAt"';

async function importForm(pool, text, { checksum, user } = {}) {
  const digest = crypto.createHash('sha256').update(text).digest('hex');
  if (checksum && String(checksum).trim().toLowerCase() !== digest) {
    throw bad('The checksum does not match the file. Nothing was changed.');
  }
  let form;
  try { form = JSON.parse(text); } catch { throw bad('This is not valid JSON. Nothing was changed.'); }
  const { ok, errors } = validateForm(form);
  if (!ok) throw bad(`The form is not valid. Nothing was changed. ${errors.slice(0, 5).join('; ')}`);
  const added = await pool.query(
    `insert into form_definition (form_id, version, status, title, checksum, body, imported_by)
     values ($1, $2, $3, $4, $5, $6, $7) on conflict (form_id, version) do nothing returning ${COLUMNS}`,
    [form.id, form.version, form.status, form.title, digest, text, user?.id ?? null]
  );
  if (added.rows.length) {
    await audit(pool, user, 'form.import', { formId: form.id, version: form.version, checksum: digest });
    return { form: added.rows[0], added: true };
  }
  const { rows } = await pool.query(`select ${COLUMNS} from form_definition where form_id = $1 and version = $2`, [form.id, form.version]);
  if (rows[0].checksum !== digest) {
    throw bad('This version is already imported with different content. Give the form a new version.', 409);
  }
  return { form: rows[0], added: false };
}

module.exports = { importForm, COLUMNS };
