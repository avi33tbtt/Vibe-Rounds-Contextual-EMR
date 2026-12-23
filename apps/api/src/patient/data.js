// What a signed-in patient can read and send. The patient comes from the token only, never from the request.
const express = require('express');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { coerce, blank, checkValue } = require('@emr/core/src/form-logic.mjs');
const { requirePatient, who } = require('./auth');
const { listAssignments, forPhr } = require('./assignments');
const { REPORTED } = require('./mark');
const { recordInput, TABLES } = require('../forms/responses');
const { KINDS } = require('../records/kinds');
const { prepare, insertRecord, inTransaction } = require('../records/routes');
const { isError } = require('../records/corrections');
const { bad, text, moment } = require('../records/values');
const { audit } = require('../auth/audit');

const DAY = 86400000;
const CHANNELS = ['phr', 'cip'];

// only what is needed to ask for a value: rules and their clinician wording stay in the EMR
function task({ id, formId, version, title, frequency, start, end, field }) {
  const { id: fieldId, label, type, unit, code, options } = field;
  return {
    assignmentId: id, formId, version, formTitle: title, frequency, start, end,
    field: { id: fieldId, label, type, ...(unit && { unit }), ...(code && { code }), ...(options && { options: options.map((o) => ({ value: o.value, label: o.label })) }) }
  };
}

// the value and unit of one entry, checked against its assignment
function check(assignment, entry) {
  if (!assignment || !forPhr(assignment.field)) throw bad('No such task.');
  const { field, start, end, stoppedAt } = assignment;
  if (blank(entry.effective)) throw bad('Say when the value was taken.');
  const effective = moment(entry.effective, 'Date');
  const day = entry.effective.slice(0, 10);
  if (day < start || (end && day > end)) throw bad('That date is outside the time of this task.');
  if (stoppedAt && Date.parse(effective) > stoppedAt.getTime()) throw bad('The clinic has stopped this task.');
  const value = blank(entry.value) ? null : coerce(field, entry.value);
  if (value === null) throw bad(`${field.label}: that entry is not valid.`);
  const unit = field.unit ? text(entry.unit ?? field.unit, 'Unit', { max: 50 }) || undefined : undefined;
  return { field, value, unit, effective };
}

async function saveRecord(client, patientId, { field, value, unit, effective }) {
  const table = TABLES[field.record];
  const input = await recordInput(client, field, value, unit, effective);
  if (!input) return null; // "no" to a yes/no question that is not an observation
  const kind = KINDS[table];
  const id = crypto.randomUUID();
  const { columns, resource } = await prepare(client, kind, patientId, id, input);
  if (field.record === 'Observation' && typeof value === 'string') {
    delete resource.valueQuantity;
    resource.valueString = input.value;
    columns.value = null;
  }
  resource.meta = { tag: [REPORTED] };
  await insertRecord(client, table, kind, patientId, id, columns, resource);
  return { kind: table, id };
}

// one entry, saved or not on its own, so one bad value does not hold back the rest of an outbox
function saveEntry(pool, patientId, channel, assignments, entry) {
  return inTransaction(pool, async (client) => {
    const sent = { assignmentId: entry.assignmentId, value: entry.value, unit: entry.unit ?? null, effective: entry.effective };
    // claim the id first: a second copy arriving at the same moment waits here
    const claim = async (row) => (await client.query(
      `insert into patient_entry (patient_id, entry_id, assignment_id, channel, sent, value, unit, flags, effective_date)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (patient_id, entry_id) do nothing`,
      [patientId, entry.id, ...row]
    )).rowCount;
    const before = async () => (await client.query('select sent from patient_entry where patient_id = $1 and entry_id = $2', [patientId, entry.id])).rows[0];
    const repeat = (old) => {
      if (!isDeepStrictEqual(old.sent, JSON.parse(JSON.stringify(sent)))) throw bad('That entry id was already used for something else.');
      return 'duplicate';
    };
    // a repeat is answered even when the task has since stopped
    const old = await before();
    if (old) return repeat(old);

    const assignment = assignments.get(entry.assignmentId);
    const checked = check(assignment, entry);
    const flags = checkValue(checked.field, checked.value, checked.unit);
    const added = await claim([assignment.id, channel, sent, JSON.stringify(checked.value), checked.unit ?? null, JSON.stringify(flags), checked.effective]);
    if (!added) return repeat(await before());
    const record = await saveRecord(client, patientId, checked);
    if (record) {
      await client.query('update patient_entry set record_kind = $3, record_id = $4 where patient_id = $1 and entry_id = $2',
        [patientId, entry.id, record.kind, record.id]);
    }
    await audit(client, who(patientId), 'patient.submit', { patient: patientId, entry: entry.id, channel });
    return 'saved';
  });
}

async function history(pool, patientId) {
  const { rows } = await pool.query(
    `select e.entry_id as id, e.assignment_id as "assignmentId", e.channel, e.value, e.unit, e.record_kind as kind, e.record_id as record,
       to_char(e.effective_date, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as effective, d.body, a.field_id as "fieldId"
     from patient_entry e join assignment a on a.id = e.assignment_id join form_definition d on d.id = a.form_definition_id
     where e.patient_id = $1 order by e.effective_date desc, e.created_at desc limit 500`, [patientId]
  );
  const wrong = new Set();
  for (const table of new Set(rows.map((r) => r.kind).filter(Boolean))) {
    const found = await pool.query(`select fhir_resource_id as id, json_content as resource from ${table} where patient_id = $1`, [patientId]);
    for (const r of found.rows) if (isError(r.resource)) wrong.add(r.id);
  }
  const forms = new Map();
  return rows.map(({ body, fieldId, kind: _kind, record, ...e }) => {
    if (!forms.has(body)) forms.set(body, JSON.parse(body).sections.flatMap((s) => s.fields));
    const field = forms.get(body).find((f) => f.id === fieldId);
    return { ...e, unit: e.unit || undefined, label: field.label, enteredInError: wrong.has(record) };
  });
}

function patientDataRoutes(pool) {
  const router = express.Router();
  const signedIn = requirePatient(pool);

  router.get('/tasks', signedIn, async (req, res) => {
    // a day of slack: the patient's day may still be yesterday here
    const yesterday = new Date(Date.now() - DAY).toISOString().slice(0, 10);
    const rows = await listAssignments(pool, req.patientId, 'a.stopped_at is null');
    await audit(pool, who(req.patientId), 'patient.tasks', { patient: req.patientId });
    res.json({ tasks: rows.filter((a) => forPhr(a.field) && (!a.end || a.end >= yesterday)).map(task) });
  });

  router.post('/submit', signedIn, express.json({ limit: '50kb' }), async (req, res) => {
    const { entries, channel = 'phr' } = req.body || {};
    if (!CHANNELS.includes(channel)) throw bad(`Channel is one of: ${CHANNELS.join(', ')}.`);
    if (!Array.isArray(entries) || !entries.length || entries.length > 100) throw bad('Send from 1 to 100 entries.');
    if (!entries.every((e) => typeof e?.id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(e.id))) throw bad('Each entry needs an id of 8 to 64 letters, digits or dashes.');
    const assignments = new Map((await listAssignments(pool, req.patientId)).map((a) => [a.id, a]));
    const results = [];
    for (const entry of entries) {
      try {
        results.push({ id: entry.id, status: await saveEntry(pool, req.patientId, channel, assignments, entry) });
      } catch (err) {
        if (!(err.status >= 400 && err.status < 500)) throw err;
        results.push({ id: entry.id, status: 'rejected', reason: err.message });
      }
    }
    res.json({ results });
  });

  router.get('/history', signedIn, async (req, res) => {
    const entries = await history(pool, req.patientId);
    await audit(pool, who(req.patientId), 'patient.history', { patient: req.patientId });
    res.json({ entries });
  });

  return router;
}

module.exports = { patientDataRoutes, saveEntry };
