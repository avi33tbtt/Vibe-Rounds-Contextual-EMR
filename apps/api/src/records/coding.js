// A coded value keeps system, code, display as shown and source. Uncoded text is allowed; a code is never guessed.
const { bad, text } = require('./values');

const SOURCE = 'urn:emr:code-source';

// a symbol cannot arrive in a request: it carries the coding a record already has, even if that code is now retired
const KEPT = Symbol('kept coding');

async function concept(db, value, label) {
  const kept = value?.[KEPT];
  if (kept) {
    const { system = null, code = null } = kept.coding?.[0] || {};
    return { system, code, json: kept };
  }
  const { system, code } = value || {};
  if (system || code) {
    const { rows } = await db.query(
      `select c.display, s.kind, s.name, s.release from concept c join concept_source s on s.id = c.source_id
       where c.system = $1 and c.code = $2 and c.active order by (s.kind = 'demo'), s.loaded_at desc limit 1`,
      [String(system), String(code)]
    );
    if (!rows.length) throw bad(`${label}: that code is not in the terminology.`);
    const { display, kind, name, release } = rows[0];
    const source = kind === 'file' ? `${name} ${release || ''}`.trim() : kind;
    return {
      system: String(system), code: String(code),
      json: { coding: [{ system: String(system), code: String(code), display, extension: [{ url: SOURCE, valueString: source }] }], text: display }
    };
  }
  const free = text(value?.text, label, { required: true });
  return { system: null, code: null, json: { text: free } };
}

module.exports = { concept, KEPT };
