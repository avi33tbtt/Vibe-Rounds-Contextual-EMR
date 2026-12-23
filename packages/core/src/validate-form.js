const Ajv = require('ajv');
const schema = require('../schema/vcei-form-1.schema.json');

const check = new Ajv({ allErrors: true, allowUnionTypes: true }).compile(schema);
const NUMERIC = ['decimal', 'integer'];
const ORDERING = ['<', '<=', '>', '>='];

function schemaMessage(e) {
  const extra = e.params.additionalProperty ? ` "${e.params.additionalProperty}"` : '';
  return `${e.instancePath || '/'} ${e.message}${extra}`;
}

// checks the schema cannot express: ids and references between fields
function crossChecks(form) {
  const errors = [];
  const fields = new Map();
  const sections = new Set();
  for (const section of form.sections) {
    if (sections.has(section.id)) errors.push(`section id "${section.id}" is used twice`);
    sections.add(section.id);
    for (const field of section.fields) {
      if (fields.has(field.id)) errors.push(`field id "${field.id}" is used twice`);
      fields.set(field.id, field);
    }
  }
  for (const field of fields.values()) {
    const at = `field "${field.id}"`;
    if ((field.type === 'choice') !== Boolean(field.options)) errors.push(`${at}: options go with type "choice" only, and are required there`);
    if (field.unit && !NUMERIC.includes(field.type)) errors.push(`${at}: only numbers have a unit`);
    if (field.showWhen) {
      const { field: ref } = field.showWhen;
      if (ref === field.id || !fields.has(ref)) errors.push(`${at}: showWhen must name another field`);
    }
    for (const rule of field.rules || []) {
      if (ORDERING.includes(rule.op) && !(NUMERIC.includes(field.type) && typeof rule.value === 'number')) {
        errors.push(`${at}: rule "${rule.op}" needs a number field and a number value`);
      }
    }
    if (field.calculate) {
      if (!NUMERIC.includes(field.type)) errors.push(`${at}: a calculated field must be a number`);
      for (const ref of Object.values(field.calculate.inputs)) {
        const input = fields.get(ref);
        if (ref === field.id || !input || !NUMERIC.includes(input.type)) errors.push(`${at}: calculate input "${ref}" must be another number field`);
      }
    }
  }
  return errors;
}

function validateForm(form) {
  if (!check(form)) return { ok: false, errors: check.errors.map(schemaMessage) };
  const errors = crossChecks(form);
  return { ok: errors.length === 0, errors };
}

module.exports = { validateForm };
