# Data model

One PostgreSQL database, owned and read only by the EMR.

- Clinical tables follow the column shape of the analytics apps (`patient`, `encounter`, `observation`,
  `diagnosis`, `procedure`, `immunization`, `medication`, `allergy`), so mapping stays simple.
  Reference: Case app `server.js` (`FHIR_TABLES`) and Patterns `shared-tables.js`.
- Each clinical row keeps a minimal FHIR R4 resource in `json_content`. No SDC is involved.
- EMR tables add: users, identity, form definitions (versioned), form responses, assignments, audit.
- Codes: LOINC for labs and vital signs, RxNorm for drugs, SNOMED CT for the rest, all through the concept
  service ([10-terminology](10-terminology.md)).
- Patient-entered values are marked as patient-reported.
- Records are corrected or marked entered-in-error, not silently deleted.
- The analytics apps never connect to this database.
