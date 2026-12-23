// The vitals on the visit screen. Codes are the ones in the demo set; if a code is not loaded, the name is kept as text.
const VITALS = [
  ['sbp', 'Systolic blood pressure', '8480-6', 'mm[Hg]', 30, 300],
  ['dbp', 'Diastolic blood pressure', '8462-4', 'mm[Hg]', 20, 200],
  ['pulse', 'Heart rate', '8867-4', '/min', 20, 300],
  ['weight', 'Body weight', '29463-7', 'kg', 0.3, 400],
  ['spo2', 'Oxygen saturation', '59408-5', '%', 30, 100]
].map(([key, label, code, unit, min, max]) => ({ key, label, system: 'http://loinc.org', code, unit, min, max }));

module.exports = { VITALS };
