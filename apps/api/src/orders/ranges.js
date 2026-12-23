// Reference and critical limits. Only a demo set exists; a number in another unit is refused, never converted.
const demo = require('../../data/demo-ranges.json');
const { bad, text } = require('../records/values');

const rangeFor = (system, code) => (system === 'http://loinc.org' ? demo.ranges.find((r) => r.code === code) : undefined);

function flagFor(value, range) {
  if (range.criticalLow !== undefined && value < range.criticalLow) return 'critical-low';
  if (range.criticalHigh !== undefined && value > range.criticalHigh) return 'critical-high';
  if (range.low !== undefined && value < range.low) return 'low';
  if (range.high !== undefined && value > range.high) return 'high';
  return 'normal';
}

function readResult(order, given = {}) {
  const raw = String(given.value ?? '').trim();
  if (!raw) throw bad('A result value is required.');
  const range = rangeFor(order.system, order.code);
  const unit = text(given.unit, 'Unit', { max: 50 });
  const number = Number(raw);
  if (range) {
    if (!Number.isFinite(number)) throw bad('This test takes a number.');
    if (unit !== range.unit) throw bad(`This test is reported in ${range.unit}.`);
    return {
      value: number, valueText: null, unit, low: range.low ?? null, high: range.high ?? null,
      criticalLow: range.criticalLow ?? null, criticalHigh: range.criticalHigh ?? null, flag: flagFor(number, range), source: demo.name
    };
  }
  const numeric = Number.isFinite(number);
  if (!numeric && unit) throw bad('Only a number has a unit.');
  return {
    value: numeric ? number : null, valueText: numeric ? null : text(raw, 'Result', { max: 500 }), unit,
    low: null, high: null, criticalLow: null, criticalHigh: null, flag: null, source: null
  };
}

module.exports = { rangeFor, flagFor, readResult };
