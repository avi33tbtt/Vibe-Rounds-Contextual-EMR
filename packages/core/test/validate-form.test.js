const test = require('node:test');
const assert = require('node:assert/strict');
const { validateForm } = require('..');

const minimal = () => ({
  format: 'vcei-form/1', id: 'f', version: '0.1.0', status: 'draft', title: 'T', contexts: [],
  sections: [{ id: 's', title: 'S', fields: [{ id: 'a', label: 'A', record: 'Observation', type: 'decimal' }] }]
});

test('a minimal form passes', () => {
  assert.deepEqual(validateForm(minimal()), { ok: true, errors: [] });
});

test('unknown fields are refused at any level', () => {
  for (const pick of [(f) => f, (f) => f.sections[0], (f) => f.sections[0].fields[0]]) {
    const form = minimal();
    pick(form).script = 'alert(1)';
    const { ok, errors } = validateForm(form);
    assert.equal(ok, false);
    assert.match(errors.join('\n'), /"script"/);
  }
});

test('an unknown format version is refused', () => {
  const { ok, errors } = validateForm({ ...minimal(), format: 'vcei-form/2' });
  assert.equal(ok, false);
  assert.match(errors.join('\n'), /\/format/);
});

test('non-objects are refused without throwing', () => {
  for (const value of [null, undefined, 1, 'form', []]) assert.equal(validateForm(value).ok, false);
});
