// People already registered who may be the same as a new one. A warning, never an automatic decision.
const tidy = (column) => `lower(regexp_replace(trim(${column}), '\\s+', ' ', 'g'))`;

async function likelyDuplicates(db, { name, phone, birthDate }) {
  const { rows } = await db.query(
    `select i.patient_id as id, i.mrn, i.name, p.gender, p.birth_date::text as "birthDate"
     from patient_identity i join patient p on p.fhir_resource_id = i.patient_id
     where i.merged_into is null and (
       (${tidy('i.name')} = ${tidy('$1::text')} and (extract(year from p.birth_date) = $3 or i.phone = $2))
       or (i.phone = $2 and p.birth_date = $4))
     order by i.mrn limit 10`,
    [name, phone, Number(birthDate.slice(0, 4)), birthDate]
  );
  return rows;
}

module.exports = { likelyDuplicates };
