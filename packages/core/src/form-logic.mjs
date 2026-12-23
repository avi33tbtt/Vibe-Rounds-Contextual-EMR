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

// The only calculations a form can ask for. Inputs in other units give no result: nothing is converted.
const CALCULATIONS = {
  bmi: {
    units: { weight: 'kg', height: 'cm' },
    run: ({ weight, height }) => Math.round((weight / (height / 100) ** 2) * 10) / 10
  }
};

// { field id: value } for each calculated field whose inputs are all there
export function calculate(form, answers = {}, units = {}) {
  const fields = new Map(fieldsOf(form).map((f) => [f.id, f]));
  const shown = visibleIds(form, answers);
  const results = {};
  for (const field of fields.values()) {
    if (!field.calculate || !shown.has(field.id)) continue;
    const { fn, inputs } = field.calculate;
    const given = {};
    const ready = Object.entries(inputs).every(([name, id]) => {
      const input = fields.get(id);
      const value = shown.has(id) ? coerce(input, answers[id]) : undefined;
      given[name] = value;
      return value > 0 && String(units[id] ?? input.unit ?? '').trim() === CALCULATIONS[fn].units[name];
    });
    const result = ready ? CALCULATIONS[fn].run(given) : NaN;
    if (Number.isFinite(result)) results[field.id] = result;
  }
  return results;
}

// choice fields are never merged: two forms may offer different options for one code
const sharedKey = (f) => f.code && f.type !== 'choice' &&
  [f.record, f.code.system, f.code.code, f.unit || '', NUMERIC.includes(f.type) ? 'number' : f.type].join('|');

// Forms filled in together: a code asked twice is one field. The first shown field owns it and later ones take its entry.
// entries is [{ answers, units }] in the order of forms; shared maps a later field id to its owner { index, id }.
export function shareAnswers(forms, entries) {
  const owners = new Map();
  const done = [];
  forms.forEach((form, index) => {
    const answers = { ...entries[index]?.answers };
    const units = { ...entries[index]?.units };
    const shared = new Map();
    for (const field of fieldsOf(form)) {
      const owner = forEmr(field) && owners.get(sharedKey(field));
      if (!owner) continue;
      const from = done[owner.index];
      shared.set(field.id, owner);
      answers[field.id] = from.answers[owner.id];
      units[field.id] = from.units[owner.id] ?? field.unit;
    }
    const shown = visibleIds(form, answers);
    for (const field of fieldsOf(form)) {
      const key = sharedKey(field);
      if (key && shown.has(field.id) && !owners.has(key)) owners.set(key, { index, id: field.id });
    }
    done.push({ answers, units, shared });
  });
  return done;
}
