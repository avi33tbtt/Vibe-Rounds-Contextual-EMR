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

const { checkValue } = require('../src/form-logic.mjs');
const fpg = fieldsOf(form).find((f) => f.id === 'fpg');

test('rules flag the limits of the DM2 test cases', () => {
  const levels = (v) => checkValue(fpg, v, 'mg/dL').map((f) => f.level);
  assert.deepEqual([53, 54, 300, 301].map(levels), [['critical'], [], [], ['warning']]);
  assert.equal(checkValue(fpg, 40, 'mg/dL')[0].draft, true);
});

test('another unit is reported and not converted or checked', () => {
  for (const unit of ['mmol/L', 'MG/DL', undefined]) {
    assert.deepEqual(checkValue(fpg, 3, unit).map((f) => f.level), ['unit'], String(unit));
  }
});

const { calculate } = require('../src/form-logic.mjs');

test('BMI of 80 kg and 170 cm is 27.7, and needs both in the right unit', () => {
  assert.deepEqual(calculate(form, { weight: '80', height: '170' }), { bmi: 27.7 });
  assert.deepEqual(calculate(form, { weight: '80' }), {});
  assert.deepEqual(calculate(form, { weight: '80', height: '0' }), {});
  assert.deepEqual(calculate(form, { weight: '80', height: '1.7' }, { height: 'm' }), {});
});
