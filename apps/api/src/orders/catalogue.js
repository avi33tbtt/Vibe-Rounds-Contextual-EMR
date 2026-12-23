// What can be ordered. Names and codes come from the concept tables; this only picks which of them to offer first.
const { searchConcepts } = require('../concepts');

const CATEGORY = { lab: 'lab', imaging: 'procedure' };
const OFFERED = {
  lab: ['4548-4', '2339-0', '2093-3', '18262-6', '2085-9', '2571-8', '38483-4', '33914-3'],
  imaging: ['399208008', '71651007', '33367005']
};

async function catalogue(db, category, q) {
  if (q) return searchConcepts(db, { q, category: CATEGORY[category], limit: 20 });
  const { rows } = await db.query(
    `select distinct on (c.code) c.system, c.code, c.display, c.unit, s.kind as "sourceKind"
     from concept c join concept_source s on s.id = c.source_id
     where c.active and c.category = $1 and c.code = any($2) order by c.code, (s.kind = 'demo'), s.loaded_at desc`,
    [CATEGORY[category], OFFERED[category]]
  );
  return rows.sort((a, b) => a.display.localeCompare(b.display));
}

module.exports = { catalogue, CATEGORY };
