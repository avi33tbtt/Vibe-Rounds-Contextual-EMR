// Files kept with a patient. Each read is checked against the patient in the path and logged.
const express = require('express');
const { bad, text } = require('../records/values');
const { findPatient } = require('../records/patients');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');

const MAX = 5 * 1024 * 1024;
const starts = (bytes) => (b) => b.subarray(0, bytes.length).equals(Buffer.from(bytes));
// type is decided by the content, never by what the caller says
const TYPES = [
  ['application/pdf', starts('%PDF-')],
  ['image/png', starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ['image/jpeg', starts([0xff, 0xd8, 0xff])]
];

const number = (v) => (/^\d{1,9}$/.test(v) ? Number(v) : 0);

function attachmentRoutes(pool) {
  const router = express.Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { rows } = await pool.query(
      `select a.id, a.name, a.media_type as "mediaType", length(a.content) as size, u.username as "uploadedBy", a.uploaded_at as "uploadedAt",
         a.removed_at as "removedAt", a.remove_reason as "removeReason"
       from attachment a join app_user u on u.id = a.uploaded_by where a.patient_id = $1 order by a.id desc`, [patient.id]
    );
    res.json({ attachments: rows });
  });

  // the body is the file itself; the name comes in the query
  router.post('/', express.raw({ type: () => true, limit: MAX }), async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const name = text(req.query.name, 'A file name', { max: 120, required: true }).replace(/[^\p{L}\p{N} ._()-]/gu, '_');
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const type = TYPES.find(([, is]) => is(body))?.[0];
    if (!type) throw bad('Only PDF, PNG and JPEG files are accepted.');
    const { rows } = await pool.query(
      'insert into attachment (patient_id, name, media_type, content, uploaded_by) values ($1, $2, $3, $4, $5) returning id',
      [patient.id, name, type, body, req.user.id]
    );
    await audit(pool, req.user, 'attachment.add', { id: rows[0].id, patient: patient.id });
    res.status(201).json({ id: rows[0].id, name, mediaType: type });
  });

  router.get('/:fileId', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { rows } = await pool.query(
      'select id, name, media_type, content from attachment where id = $1 and patient_id = $2 and removed_at is null',
      [number(req.params.fileId), patient.id]
    );
    if (!rows.length) throw bad('No such file.', 404);
    const file = rows[0];
    await audit(pool, req.user, 'attachment.read', { id: file.id, patient: patient.id });
    res.attachment(file.name);
    res.set({ 'Content-Type': file.media_type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    res.send(file.content);
  });

  // hidden, not erased
  router.post('/:fileId/remove', requireUser(pool, 'doctor'), express.json({ limit: '2kb' }), async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const reason = text(req.body?.reason, 'A reason', { max: 500, required: true });
    const id = number(req.params.fileId);
    const { rowCount } = await pool.query(
      'update attachment set removed_by = $3, removed_at = now(), remove_reason = $4 where id = $1 and patient_id = $2 and removed_at is null',
      [id, patient.id, req.user.id, reason]
    );
    if (!rowCount) throw bad('No such file.', 404);
    await audit(pool, req.user, 'attachment.remove', { id, patient: patient.id });
    res.json({ removed: id });
  });

  return router;
}

module.exports = { attachmentRoutes };
