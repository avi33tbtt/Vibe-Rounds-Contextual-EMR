// One line of a release file -> rows: { code, display, rank, active } or { child, parent }. Ported from the Cohort app.
const { bad } = require('./files');

const SYSTEMS = {
  snomed: 'http://snomed.info/sct',
  loinc: 'http://loinc.org',
  rxnorm: 'http://www.nlm.nih.gov/research/umls/rxnorm',
  icd10: 'http://hl7.org/fhir/sid/icd-10',
  icd10cm: 'http://hl7.org/fhir/sid/icd-10-cm'
};

// RxNorm term types, best name first
const RX_TTY = ['IN', 'PIN', 'MIN', 'SCD', 'SBD', 'GPCK', 'BPCK', 'SCDG', 'SBDG', 'BN', 'DF', 'SCDF', 'SBDF'];

function csvFields(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') cur += c;
      else if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (quoted) throw bad('a quoted value is not closed');
  out.push(cur.trim());
  return out;
}

const tabs = (line, header) => {
  const f = line.split('\t');
  if (f.length < header) throw bad('too few tab-separated columns');
  return f;
};

const pipes = (line, min) => {
  const f = line.split('|');
  if (f.length < min) throw bad('too few | separated columns');
  return f;
};

const icdDot = (c) => (c.length > 3 && !c.includes('.') ? `${c.slice(0, 3)}.${c.slice(3)}` : c);

// each parser is made per load so it can remember the header
const TYPES = {
  'snomed-descriptions': { label: 'SNOMED CT names (RF2 descriptions)', system: SYSTEMS.snomed, parser: () => (line) => {
    const f = tabs(line, 9);
    if (f[0] === 'id' || f[2] !== '1') return null;
    if (f[6] === '900000000000003001') return { code: f[4], display: f[7].replace(/\s+\([^()]*\)$/, ''), rank: 0 };
    return f[6] === '900000000000013009' ? { code: f[4], display: f[7], rank: 1 } : null;
  } },
  'snomed-relationships': { label: 'SNOMED CT relationships (RF2)', system: SYSTEMS.snomed, parser: () => (line) => {
    const f = tabs(line, 10);
    if (f[0] === 'id' || f[2] !== '1' || f[7] !== '116680003') return null;
    return { child: f[4], parent: f[5] };
  } },
  loinc: { label: 'LOINC table (Loinc.csv)', system: SYSTEMS.loinc, parser: () => {
    let cols;
    return (line) => {
      const f = csvFields(line);
      if (!cols) {
        const up = f.map((x) => x.toUpperCase());
        const name = up.indexOf('LONG_COMMON_NAME');
        cols = { code: up.indexOf('LOINC_NUM'), name: name >= 0 ? name : up.indexOf('COMPONENT'), status: up.indexOf('STATUS') };
        if (cols.code < 0 || cols.name < 0) throw bad('this is not Loinc.csv: LOINC_NUM or name column is missing');
        return null;
      }
      if (f.length <= Math.max(cols.code, cols.name, cols.status)) throw bad('too few columns');
      // a retired code stays readable, so it is kept but not offered
      return { code: f[cols.code], display: f[cols.name], rank: 0, active: !/deprecated/i.test(f[cols.status] || '') };
    };
  } },
  'rxnorm-names': { label: 'RxNorm names (RXNCONSO.RRF)', system: SYSTEMS.rxnorm, parser: () => (line) => {
    const f = pipes(line, 15);
    if (f[11] !== 'RXNORM' || f[1] !== 'ENG') return null;
    const rank = RX_TTY.indexOf(f[12]);
    return { code: f[0], display: f[14], rank: rank < 0 ? RX_TTY.length : rank };
  } },
  'rxnorm-links': { label: 'RxNorm links (RXNREL.RRF)', system: SYSTEMS.rxnorm, parser: () => (line) => {
    const f = pipes(line, 11);
    if (f[10] !== 'RXNORM' || !f[0] || !f[4]) return null;
    if (f[3] === 'RN') return { child: f[4], parent: f[0] };
    return f[3] === 'RB' ? { child: f[0], parent: f[4] } : null;
  } },
  'icd10cm-order': { label: 'ICD-10-CM order file', system: SYSTEMS.icd10cm, deriveParents: true, parser: () => (line) => {
    if (!/^\d{5} [A-Z][0-9A-Z]{2}/.test(line)) throw bad('this is not an ICD-10-CM order file line');
    return { code: icdDot(line.slice(6, 13).trim()), display: line.slice(77).trim() || line.slice(16, 76).trim(), rank: 0 };
  } },
  // the person chooses the system: a standard one above, or a facility URI for local codes
  csv: { label: 'CSV: code,name[,parent_code]', system: null, parser: () => {
    let seen = false;
    return (line) => {
      const f = csvFields(line);
      if (!seen) {
        seen = true;
        if (/^(code|id|concept)/i.test(f[0]) && /(name|display|term|desc)/i.test(f[1] || '')) return null;
      }
      const [code, display, parent] = f;
      if (!code || !display) throw bad('each line needs a code and a name');
      return { code, display, rank: 0, parent: parent && parent !== code ? parent : '' };
    };
  } }
};

function detectType(name, firstLine = '') {
  const n = String(name).replace(/\.gz$/i, '');
  if (/^sct2_Relationship_Snapshot.*\.txt$/i.test(n)) return 'snomed-relationships';
  if (/^sct2_Description_Snapshot-en.*\.txt$/i.test(n)) return 'snomed-descriptions';
  if (/^loinc\.csv$/i.test(n)) return 'loinc';
  if (/^RXNCONSO\.RRF$/i.test(n)) return 'rxnorm-names';
  if (/^RXNREL\.RRF$/i.test(n)) return 'rxnorm-links';
  if (/^icd10cm_order_.*\.txt$/i.test(n)) return 'icd10cm-order';
  if (/\.csv$/i.test(n)) return /LOINC_NUM/i.test(firstLine) ? 'loinc' : 'csv';
  return null;
}

module.exports = { TYPES, SYSTEMS, detectType, csvFields, icdDot };
