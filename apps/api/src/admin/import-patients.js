// Existing patients from a CSV file. A dry run checks every row; a real run writes all rows or none.
const { bad } = require('../records/values');
const { registration } = require('../records/registration');
const { likelyDuplicates } = require('../records/duplicates');
const { addPatient } = require('../records/patients');

const COLUMNS = ['name', 'gender', 'birthDate', 'age', 'phone', 'address'];
const MAX_ROWS = 2000;

// quoted fields may hold commas, line breaks and doubled quotes
function parseCsv(source) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const s = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (s[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; } else if (c === '\n') { rows.push([...row, field]); row = []; field = ''; } else field += c;
  }
  if (quoted) throw bad('A quoted field is not closed.');
  if (field !== '' || row.length) rows.push([...row, field]);
  return rows.filter((r) => r.some((v) => v.trim()));
}

function readRows(csv) {
  if (typeof csv !== 'string') throw bad('Send the CSV file text.');
  const [head, ...lines] = parseCsv(csv);
  const names = (head || []).map((h) => h.trim());
  const unknown = names.filter((n) => !COLUMNS.includes(n));
  if (!names.includes('name') || !names.includes('gender') || unknown.length || new Set(names).size !== names.length) {
    throw bad(`The first line names the columns: ${COLUMNS.join(', ')}. name and gender are needed.`);
  }
  if (!lines.length || lines.length > MAX_ROWS) throw bad(`A file holds 1 to ${MAX_ROWS} patients.`);
  return lines.map((line) => (line.length === names.length
    ? Object.fromEntries(names.map((n, i) => [n, line[i].trim()]))
    : null));
}

// rows are numbered as in a spreadsheet, where the first patient is row 2
async function importPatients(db, csv, write) {
  const rows = readRows(csv);
  const errors = [];
  const seen = new Map();
  for (const [i, body] of rows.entries()) {
    const row = i + 2;
    try {
      if (!body) throw bad('The number of fields does not match the first line.');
      const who = registration(body);
      const key = `${who.name.toLowerCase().replace(/\s+/g, ' ')}|${who.birthDate}|${who.phone}`;
      if (seen.has(key)) throw bad(`Same person as row ${seen.get(key)}.`);
      seen.set(key, row);
      const [match] = await likelyDuplicates(db, who);
      if (match) throw bad(`May already be registered as ${match.mrn}.`);
    } catch (err) {
      if (err.status !== 400) throw err;
      errors.push({ row, error: err.message });
    }
  }
  if (write && !errors.length) for (const body of rows) await addPatient(db, body);
  return { rows: rows.length, errors, written: write && !errors.length ? rows.length : 0 };
}

module.exports = { importPatients, parseCsv };
