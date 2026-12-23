const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateForm } = require('..');

test('the hand-made DM2 form passes', () => {
  assert.deepEqual(validateForm(require('../forms/dm2-monitoring.json')), { ok: true, errors: [] });
});

const dir = path.join(__dirname, 'bad');
for (const file of fs.readdirSync(dir)) {
  test(`bad sample ${file} is refused for the right reason`, () => {
    const { expect, form } = require(path.join(dir, file));
    const { ok, errors } = validateForm(form);
    assert.equal(ok, false);
    assert.ok(errors.join('\n').includes(expect), errors.join('\n'));
  });
}
