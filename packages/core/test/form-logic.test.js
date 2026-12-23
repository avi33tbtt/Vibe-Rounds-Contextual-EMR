const test = require('node:test');
const assert = require('node:assert/strict');
const { visibleIds, coerce, fieldsOf } = require('../src/form-logic.mjs');
const form = require('../forms/dm2-monitoring.json');

test('skip logic shows severity only after a low sugar episode', () => {
  assert.equal(visibleIds(form, {}).has('hypo_severity'), false);
  assert.equal(visibleIds(form, { hypo: 'false' }).has('hypo_severity'), false);
  assert.equal(visibleIds(form, { hypo: 'true' }).has('hypo_severity'), true);
  assert.equal(visibleIds(form, {}).size, fieldsOf(form).length - 1);
});

test('entries are read as the declared type', () => {
  assert.equal(coerce({ type: 'integer' }, '1.5'), null);
  assert.equal(coerce({ type: 'decimal' }, '7.4'), 7.4);
  assert.equal(coerce({ type: 'decimal' }, ' '), undefined);
  assert.equal(coerce({ type: 'date' }, '2026-02-31'), null);
  assert.equal(coerce({ type: 'choice', options: [{ value: 'a' }] }, 'b'), null);
});
