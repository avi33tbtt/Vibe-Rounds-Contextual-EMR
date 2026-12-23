// Insurers, a patient's policies, and claims made from invoices.
const { bad, text, date } = require('../records/values');
const { facilityName } = require('../admin/areas');
const { findPatient } = require('../records/patients');
const { inTransaction } = require('../records/routes');
const { requireUser } = require('../auth/routes');
const { audit } = require('../auth/audit');
const { number } = require('../orders/state');
const { FORMATS } = require('./claim-formats');

const POLICY = `select y.id, y.patient_id, r.name as insurer, y.member_number as "memberNumber",
  to_char(y.valid_from, 'YYYY-MM-DD') as "validFrom", to_char(y.valid_to, 'YYYY-MM-DD') as "validTo" from policy y join insurer r on r.id = y.insurer_id`;

// coded or written diagnoses of the visits whose orders are on this invoice
async function diagnosesFor(db, patientId, invoiceId) {
  const { rows } = await db.query(
    `select distinct d.code, d.code_system as system, d.json_content -> 'code' ->> 'text' as text
     from diagnosis d where d.patient_id = $1
       and coalesce(d.json_content -> 'verificationStatus' -> 'coding' -> 0 ->> 'code', '') <> 'entered-in-error'
       and d.json_content -> 'encounter' ->> 'reference' in (
         select 'Encounter/' || o.encounter_id from invoice i, jsonb_array_elements(i.lines) line
           join charge c on c.id = (line ->> 'id')::int join clinical_order o on o.id = c.order_id where i.id = $2)`,
    [patientId, invoiceId]
  );
  return rows;
}

function claimRoutes(router, pool, env = process.env) {
  const desk = requireUser(pool, 'admin', 'frontdesk');
  const admin = requireUser(pool, 'admin');

  router.get('/insurers', desk, async (_req, res) => {
    res.json({ insurers: (await pool.query('select id, name from insurer order by name')).rows });
  });
  router.post('/insurers', admin, async (req, res) => {
    const name = text(req.body?.name, 'An insurer name', { max: 120, required: true });
    const { rows } = await pool.query('insert into insurer (name) values ($1) on conflict do nothing returning id', [name]);
    if (!rows.length) throw bad('That insurer is already listed.', 409);
    await audit(pool, req.user, 'insurer.add', { id: rows[0].id });
    res.status(201).json({ id: rows[0].id });
  });

  router.get('/patients/:id/insurance', desk, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const policies = (await pool.query(`${POLICY} where y.patient_id = $1 order by y.id`, [patient.id])).rows;
    const claims = (await pool.query(
      `select c.id, c.invoice_id as "invoiceId", c.format, c.created_at as "createdAt", c.cancelled_at as "cancelledAt"
       from claim c join invoice i on i.id = c.invoice_id where i.patient_id = $1 order by c.id desc`, [patient.id]
    )).rows;
    await audit(pool, req.user, 'insurance.read', { patient: patient.id });
    res.json({ policies, claims });
  });

  router.post('/patients/:id/policies', desk, async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const memberNumber = text(req.body?.memberNumber, 'A member number', { max: 60, required: true });
    const from = date(req.body.validFrom, 'Valid from', { future: true });
    const to = date(req.body.validTo, 'Valid to', { future: true });
    if (!from || !to || to < from) throw bad('Give the dates the policy is valid from and to.');
    const insurer = (await pool.query('select id from insurer where id = $1', [number(String(req.body.insurerId))])).rows[0];
    if (!insurer) throw bad('Choose an insurer.', 404);
    const { rows } = await pool.query(
      'insert into policy (patient_id, insurer_id, member_number, valid_from, valid_to) values ($1, $2, $3, $4, $5) returning id',
      [patient.id, insurer.id, memberNumber, from, to]
    );
    await audit(pool, req.user, 'policy.add', { id: rows[0].id, patient: patient.id });
    res.status(201).json({ id: rows[0].id });
  });

  router.post('/invoices/:invoiceId/claims', desk, async (req, res) => {
    const format = req.body?.format || 'emr-claim/1';
    if (!Object.hasOwn(FORMATS, format)) throw bad('No such claim format.');
    const id = await inTransaction(pool, async (client) => {
      const invoice = (await client.query(
        `select id, patient_id, lines, total::text as total, cancelled_at, to_char(created_at, 'YYYY-MM-DD') as day
         from invoice where id = $1 for update`, [number(req.params.invoiceId)]
      )).rows[0];
      if (!invoice) throw bad('No such invoice.', 404);
      if (invoice.cancelled_at) throw bad('This invoice is cancelled.', 409);
      const policy = (await client.query(`${POLICY} where y.id = $1`, [number(String(req.body.policyId))])).rows[0];
      if (!policy || policy.patient_id !== invoice.patient_id) throw bad('Choose a policy of this patient.', 404);
      if (invoice.day < policy.validFrom || invoice.day > policy.validTo) throw bad('The policy was not valid on the invoice date.', 409);
      const content = FORMATS[format]({
        facility: await facilityName(client, env), patient: await findPatient(client, invoice.patient_id), policy, invoice,
        diagnoses: await diagnosesFor(client, invoice.patient_id, invoice.id)
      });
      const { rows } = await client.query(
        `insert into claim (invoice_id, policy_id, format, content, created_by) values ($1, $2, $3, $4, $5)
         on conflict do nothing returning id`, [invoice.id, policy.id, format, content, req.user.id]
      );
      if (!rows.length) throw bad('This invoice already has a claim. Cancel it first.', 409);
      await audit(client, req.user, 'claim.make', { id: rows[0].id, invoice: invoice.id });
      return rows[0].id;
    });
    res.status(201).json({ id });
  });

  router.get('/claims/:claimId/export', desk, async (req, res) => {
    const id = number(req.params.claimId);
    const claim = (await pool.query('select content from claim where id = $1 and cancelled_at is null', [id])).rows[0];
    if (!claim) throw bad('No such claim.', 404);
    await audit(pool, req.user, 'claim.export', { id });
    res.attachment(`claim-${id}.json`);
    res.set('Cache-Control', 'no-store').json(claim.content);
  });

  router.post('/claims/:claimId/cancel', desk, async (req, res) => {
    const id = number(req.params.claimId);
    const done = await pool.query('update claim set cancelled_at = now(), cancelled_by = $2 where id = $1 and cancelled_at is null', [id, req.user.id]);
    if (!done.rowCount) throw bad('No such claim.', 404);
    await audit(pool, req.user, 'claim.cancel', { id });
    res.json({ cancelled: id });
  });
}

module.exports = { claimRoutes };
