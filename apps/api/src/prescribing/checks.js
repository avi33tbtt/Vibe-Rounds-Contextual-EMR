// Allergy, duplicate and interaction checks. They know only the demo list, and say which medicines they could not check.
const list = require('../../data/demo-safety.json');
const { isError } = require('../records/corrections');

const RXNORM = 'http://www.nlm.nih.gov/research/umls/rxnorm';
const SOURCE = { name: list.name, note: list.note, demo: true };
const says = (textValue, name) => new RegExp(`(^|[^a-z])${name}($|[^a-z])`, 'i').test(textValue);

// by code, and by name so that typed medicines are caught too
function ingredients(concept) {
  const codes = (concept?.coding || []).filter((c) => c.system === RXNORM).map((c) => c.code);
  return list.ingredients
    .filter((i) => i.codes.some((c) => codes.includes(c)) || i.names.some((n) => says(concept?.text || '', n)))
    .map((i) => i.id);
}

// still being taken, as far as the record can tell: no end means yes
function isCurrent(resource, now = Date.now()) {
  if (isError(resource) || ['stopped', 'completed', 'not-taken'].includes(resource.status)) return false;
  const days = resource.dosage?.[0]?.timing?.repeat?.boundsDuration?.value;
  return !days || Date.parse(resource.effectiveDateTime) + days * 86400000 > now;
}

function allergyHits(allergy, ingredient) {
  const substance = allergy.code?.text || '';
  const names = list.ingredients.find((i) => i.id === ingredient).names;
  const codes = (allergy.code?.coding || []).map((c) => c.code);
  const direct = names.some((n) => says(substance, n)) ||
    list.ingredients.find((i) => i.id === ingredient).codes.some((c) => codes.includes(c));
  return direct || list.allergyGroups.some((g) => g.covers.includes(ingredient) && g.names.some((n) => says(substance, n)));
}

// planned: FHIR concepts about to be prescribed; current and allergies: FHIR resources on record
function check(planned, current, allergies) {
  const warnings = new Map();
  const unchecked = new Set();
  const warn = (key, type, message) => warnings.set(key, { key, type, message });
  const known = (concept) => {
    const found = ingredients(concept);
    if (!found.length) unchecked.add(concept?.text || 'a medicine without a name');
    return found;
  };
  const taken = current.filter((r) => isCurrent(r)).flatMap((r) => known(r.medicationCodeableConcept));
  const live = allergies.filter((a) => !isError(a) && a.clinicalStatus?.coding?.[0]?.code !== 'inactive');
  const before = [];
  for (const concept of planned) {
    const mine = known(concept);
    for (const one of mine) {
      for (const allergy of live.filter((a) => allergyHits(a, one))) {
        warn(`allergy:${one}:${allergy.code.text}`, 'allergy', `Recorded allergy to ${allergy.code.text}: ${concept.text}.`);
      }
      if (taken.includes(one)) warn(`duplicate:${one}`, 'duplicate', `The patient already has ${one} on record as current.`);
      if (before.includes(one)) warn(`duplicate:${one}`, 'duplicate', `${one} is on this prescription twice.`);
      for (const { pair, effect } of list.interactions.filter((x) => x.pair.includes(one))) {
        const other = pair.find((p) => p !== one);
        if (taken.includes(other) || before.includes(other)) {
          warn(`interaction:${[...pair].sort().join('+')}`, 'interaction', `${pair.join(' with ')}: ${effect}`);
        }
      }
    }
    before.push(...mine);
  }
  return { source: SOURCE, warnings: [...warnings.values()], unchecked: [...unchecked] };
}

async function checkPatient(db, patientId, planned) {
  const read = async (table) => (await db.query(`select json_content as resource from ${table} where patient_id = $1`, [patientId])).rows.map((r) => r.resource);
  return check(planned, await read('medication'), await read('allergy'));
}

module.exports = { check, checkPatient };
