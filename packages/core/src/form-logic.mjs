// What a form means while it is filled in. Shared by the API and the web app. No code from a form is ever run.
export const NUMERIC = ['decimal', 'integer'];

export const fieldsOf = (form) => form.sections.flatMap((s) => s.fields);

export const forEmr = (field) => !field.audience || field.audience.includes('emr');

export const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

// an entry as the type the field declares; undefined when blank, null when it does not fit
export function coerce(field, raw) {
  if (blank(raw)) return undefined;
  if (NUMERIC.includes(field.type)) {
    const n = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
    if (!Number.isFinite(n) || (field.type === 'integer' && !Number.isInteger(n))) return null;
    return n;
  }
  if (field.type === 'boolean') {
    if (raw === true || raw === 'true') return true;
    return raw === false || raw === 'false' ? false : null;
  }
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (field.type === 'choice') return field.options.some((o) => o.value === text) ? text : null;
  if (field.type === 'date') {
    const real = /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);
    return real ? text : null;
  }
  return text.length <= 500 ? text : null;
}

export function compare(left, op, right) {
  if (left === undefined || left === null) return false;
  if (op === '=') return left === right;
  if (op === '!=') return left !== right;
  if (typeof left !== 'number' || typeof right !== 'number') return false;
  return { '<': left < right, '<=': left <= right, '>': left > right, '>=': left >= right }[op] === true;
}

// ids of the fields to show; a field that depends on a hidden field is hidden too
export function visibleIds(form, answers = {}) {
  const fields = new Map(fieldsOf(form).map((f) => [f.id, f]));
  const known = new Map();
  const shown = (id) => {
    if (known.has(id)) return known.get(id);
    known.set(id, false); // stops a loop of conditions
    const field = fields.get(id);
    let ok = Boolean(field) && forEmr(field);
    if (ok && field.showWhen) {
      const { field: ref, op, value } = field.showWhen;
      ok = shown(ref) && compare(coerce(fields.get(ref), answers[ref]), op, value);
    }
    known.set(id, ok);
    return ok;
  };
  return new Set([...fields.keys()].filter(shown));
}

// Flags for one value. A unit that differs from the form's is reported and the rules are skipped: nothing is converted.
export function checkValue(field, value, unit) {
  if (value === undefined || value === null) return [];
  if (field.unit && unit !== field.unit) {
    const given = unit ? `"${unit}"` : 'no unit';
    return [{ fieldId: field.id, level: 'unit', message: `${field.label}: ${given} entered, the form uses "${field.unit}". Not converted or checked.`, draft: false }];
  }
  return (field.rules || []).filter((r) => compare(value, r.op, r.value)).map((r) => ({
    fieldId: field.id, level: r.level,
    message: `${field.label} ${r.op} ${r.value}${field.unit ? ` ${field.unit}` : ''}: ${r.message}`,
    draft: !r.reviewedBy // shown as a draft until someone has reviewed the rule
  }));
}
