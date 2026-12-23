// A filled form: the answers are kept with the form version, and each answer also becomes a clinical record.
const express = require('express');
const crypto = require('node:crypto');
const { fieldsOf, visibleIds, coerce, blank, checkValue, calculate, shareAnswers } = require('@emr/core/src/form-logic.mjs');
const { findForm } = require('./routes');
const { bad, text, moment } = require('../records/values');
const { KINDS } = require('../records/kinds');
const { KEPT } = require('../records/coding');
const { prepare, insertRecord, inTransaction } = require('../records/routes');
const { findPatient } = require('../records/patients');
const { audit } = require('../auth/audit');

const TABLES = {
  Observation: 'observation', Condition: 'diagnosis', Procedure: 'procedure', Immunization: 'immunization',
  MedicationStatement: 'medication', AllergyIntolerance: 'allergy'
};
const DATE_INPUT = { Condition: 'onset', Procedure: 'performed', Immunization: 'occurred', MedicationStatement: 'prescribed' };

// the code comes from the form file; the terminology only supplies its source. No code is made up.
async function coding(db, code, label) {
  if (!code) return { text: label };
  const { rows } = await db.query(
    `select c.display, s.kind, s.name, s.release from concept c join concept_source s on s.id = c.source_id
     where c.system = $1 and c.code = $2 and c.active order by (s.kind = 'demo'), s.loaded_at desc limit 1`,
    [code.system, code.code]
  );
  const found = rows[0];
  const source = !found ? 'form' : found.kind === 'file' ? `${found.name} ${found.release || ''}`.trim() : found.kind;
  const display = found?.display || label;
  return { coding: [{ system: code.system, code: code.code, display, extension: [{ url: 'urn:emr:code-source', valueString: source }] }], text: display };
}

// the input of one record, or null when the answer records nothing
async function recordInput(db, field, value, unit, effective) {
  const option = field.type === 'choice' ? field.options.find((o) => o.value === value) : null;
  if (field.record === 'Observation') {
    return { concept: { [KEPT]: await coding(db, field.code, field.label) }, value: option ? option.label : value, unit, effective };
  }
  if (value === false) return null; // "no" is not a diagnosis, allergy or procedure
  if (typeof value === 'number') throw bad(`${field.label}: a number cannot be saved as ${field.record}.`);
  let concept;
  if (option) concept = await coding(db, option.code, option.label);
  else if (value === true || field.type === 'date') concept = await coding(db, field.code, field.label);
  else concept = { text: value };
  const when = field.type === 'date' ? value : field.record === 'Condition' ? undefined : effective;
  return { concept: { [KEPT]: concept }, ...(DATE_INPUT[field.record] && { [DATE_INPUT[field.record]]: when }) };
}

// checks every entry against the form; nothing is saved if one is wrong
function readEntries(form, answers, units) {
  const fields = new Map(fieldsOf(form).map((f) => [f.id, f]));
  for (const id of Object.keys(answers)) if (!fields.has(id)) throw bad(`The form has no field "${id}".`);
  const shown = visibleIds(form, answers);
  const entries = [];
  for (const field of fields.values()) {
    if (field.calculate || !shown.has(field.id) || blank(answers[field.id])) continue;
    const value = coerce(field, answers[field.id]);
    if (value === null) throw bad(`${field.label}: that entry is not valid.`);
    let unit;
    if (field.unit) unit = text(Object.hasOwn(units, field.id) ? units[field.id] : field.unit, 'Unit', { max: 50 }) || undefined;
    entries.push({ field, value, unit });
  }
  // worked out here; a value sent for a calculated field is ignored
  for (const [id, value] of Object.entries(calculate(form, answers, units))) {
    const field = fields.get(id);
    entries.push({ field, value, unit: field.unit });
  }
  return entries;
}

const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

// Saves one or more forms as one visit, all or nothing. A value two forms share becomes one record, named by both responses.
async function saveResponses(pool, { patientId, user, items, effective: when, encounterId: visit }) {
  if (!Array.isArray(items) || !items.length || items.length > 10) throw bad('Send from 1 to 10 forms.');
  const definitions = [];
  for (const item of items) definitions.push(await findForm(pool, item?.formId, item?.version));
  const forms = definitions.map((d) => JSON.parse(d.body));
  if (new Set(forms.map((f) => f.id)).size !== forms.length) throw bad('Each form can be open once.');
  const filled = shareAnswers(forms, items.map((i) => ({ answers: plain(i.answers), units: plain(i.units) })));
  const read = filled.map((f, i) => readEntries(forms[i], f.answers, f.units));
  if (!read.some((entries) => entries.length)) throw bad('Enter at least one value.');
  const effective = moment(when, 'Date') || new Date().toISOString();
  const encounterId = visit ? String(visit) : null;

  return inTransaction(pool, async (client) => {
    const responses = [];
    const made = []; // per form: field id -> record, so a later form can point at it
    for (const [index, entries] of read.entries()) {
      const form = forms[index];
      const own = new Map();
      made.push(own);
      if (!entries.length) continue;
      const id = crypto.randomUUID();
      const records = [];
      for (const { field, value, unit } of entries) {
        const owner = filled[index].shared.get(field.id);
        if (owner) {
          const record = made[owner.index].get(owner.id);
          if (record) records.push({ ...record, fieldId: field.id });
          continue;
        }
        const table = TABLES[field.record];
        const kind = KINDS[table];
        const input = await recordInput(client, field, value, unit, effective);
        if (!input) continue;
        if (!kind.roles.includes(user.role)) throw bad(`Your role cannot record "${field.label}". Nothing was saved.`, 403);
        const recordId = crypto.randomUUID();
        const { columns, resource } = await prepare(client, kind, patientId, recordId, { ...input, encounterId });
        // text stays text, even when it looks like a number
        if (field.record === 'Observation' && typeof value === 'string') {
          delete resource.valueQuantity;
          resource.valueString = input.value;
          columns.value = null;
        }
        await insertRecord(client, table, kind, patientId, recordId, columns, resource);
        const record = { fieldId: field.id, kind: table, id: recordId };
        records.push(record);
        own.set(field.id, record);
      }
      const kept = Object.fromEntries(entries.map((e) => [e.field.id, e.value]));
      const keptUnits = Object.fromEntries(entries.filter((e) => e.unit).map((e) => [e.field.id, e.unit]));
      const flags = entries.flatMap((e) => checkValue(e.field, e.value, e.unit));
      await client.query(
        `insert into form_response (id, form_definition_id, patient_id, encounter_id, answers, units, records, flags, effective_date, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [id, definitions[index].id, patientId, encounterId, kept, keptUnits, JSON.stringify(records), JSON.stringify(flags), effective, user.id]
      );
      await audit(client, user, 'response.add', { id, formId: form.id, version: form.version });
      responses.push({ id, formId: form.id, version: form.version, answers: kept, units: keptUnits, records, flags });
    }
    return responses;
  });
}

function responseRoutes(pool) {
  const router = express.Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { rows } = await pool.query(
      `select r.id, d.form_id as "formId", d.version, r.answers, r.units, r.records, r.flags,
         to_char(r.effective_date, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as effective
       from form_response r join form_definition d on d.id = r.form_definition_id
       where r.patient_id = $1 order by r.created_at desc`,
      [patient.id]
    );
    res.json({ responses: rows });
  });

  router.post('/', express.json({ limit: '100kb' }), async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const input = req.body || {};
    const [response] = await saveResponses(pool, { patientId: patient.id, user: req.user, items: [input], effective: input.effective, encounterId: input.encounterId });
    res.status(201).json({ response });
  });

  router.post('/together', express.json({ limit: '500kb' }), async (req, res) => {
    const patient = await findPatient(pool, req.params.id);
    const { forms, effective, encounterId } = req.body || {};
    res.status(201).json({ responses: await saveResponses(pool, { patientId: patient.id, user: req.user, items: forms, effective, encounterId }) });
  });

  return router;
}

module.exports = { responseRoutes, saveResponses, recordInput, TABLES };
