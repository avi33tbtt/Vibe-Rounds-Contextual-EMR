// The one concept service: no other module keeps its own code list.

const likeEscape = (text) => text.replace(/[\\%_]/g, '\\$&');

// rank: 0 exact code, 1 exact name or synonym, 2 starts with, 3 contains
const SEARCH = `
  select c.system, c.code, c.display, c.category, c.unit, s.name as source, s.kind as "sourceKind",
         min(case
               when lower(c.code) = $1 then 0
               when lower(t.term) = $1 then 1
               when lower(t.term) like $2 then 2
               else 3
             end) as rank
  from concept c
  join concept_source s on s.id = c.source_id
  cross join lateral (
    select c.display as term
    union all select y.term from concept_synonym y where y.concept_id = c.id
  ) t
  where c.active
    and (lower(c.code) = $1 or lower(t.term) like $3)
    and ($4::text is null or c.system = $4)
    and ($5::text is null or c.category = $5)
  group by c.id, s.id
  order by rank, (s.kind = 'demo'), c.display, c.code
  limit $6`;

async function searchConcepts(pool, { q, system, category, limit = 20 } = {}) {
  const text = String(q ?? '').trim().toLowerCase();
  if (!text) return [];
  const like = likeEscape(text);
  const max = Math.min(Math.max(Math.trunc(Number(limit)) || 20, 1), 100);
  const { rows } = await pool.query(SEARCH, [text, `${like}%`, `%${like}%`, system || null, category || null, max]);
  return rows.map(({ rank: _rank, ...concept }) => concept);
}

module.exports = { searchConcepts };
