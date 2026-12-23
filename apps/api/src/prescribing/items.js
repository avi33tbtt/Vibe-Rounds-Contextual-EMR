// One line of a prescription: medicine, dose, route, frequency and duration. All but the instructions are required.
const { bad, text } = require('../records/values');

const UNITS = ['tablet', 'capsule', 'mg', 'mcg', 'g', 'mL', 'unit', 'puff', 'drop', 'application'];
const ROUTES = ['oral', 'sublingual', 'inhaled', 'subcutaneous', 'intramuscular', 'intravenous', 'topical', 'eye', 'ear', 'nasal', 'rectal'];
const FREQUENCIES = ['once a day', 'twice a day', 'three times a day', 'four times a day', 'at night', 'every 4 hours', 'every 6 hours',
  'every 8 hours', 'once a week', 'when needed', 'one dose only'];

function readItem(input, index) {
  const at = `Medicine ${index + 1}`;
  const { concept, unit, route, frequency } = input || {};
  const dose = Number(input?.dose);
  const days = Number(input?.days);
  if (!Number.isFinite(dose) || dose <= 0 || dose > 100000) throw bad(`${at}: give a dose above 0.`);
  if (!UNITS.includes(unit)) throw bad(`${at}: choose a dose unit.`);
  if (!ROUTES.includes(route)) throw bad(`${at}: choose a route.`);
  if (!FREQUENCIES.includes(frequency)) throw bad(`${at}: choose how often.`);
  if (!Number.isInteger(days) || days < 1 || days > 365) throw bad(`${at}: the duration is 1 to 365 days.`);
  return { concept, dose, unit, route, frequency, days, instructions: text(input.instructions, `${at} instructions`, { max: 300 }) };
}

// the same words on screen, on paper and in the record
const line = (i) => [`${i.dose} ${i.unit}`, i.route, i.frequency, `for ${i.days} day${i.days === 1 ? '' : 's'}`, i.instructions].filter(Boolean).join(', ');

const dosage = (i) => ({
  text: line(i),
  route: { text: i.route },
  timing: {
    code: { text: i.frequency },
    repeat: { boundsDuration: { value: i.days, unit: 'd', system: 'http://unitsofmeasure.org', code: 'd' } }
  },
  doseAndRate: [{ doseQuantity: { value: i.dose, unit: i.unit } }]
});

module.exports = { readItem, line, dosage, UNITS, ROUTES, FREQUENCIES };
