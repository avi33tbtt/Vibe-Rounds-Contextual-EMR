# FHIR export and analytics

The EMR exports files; a person imports them into an analytics app. The apps need no EMR connection.

## Export

- FHIR R4 as `.ndjson` or Bundle `.json`, which the Case, Cohort and Patterns import screens accept.
- Resources: Patient, Encounter, Observation, Condition, Procedure, Immunization, MedicationStatement,
  AllergyIntolerance. References use `Patient/<id>`.
- De-identified by default: pseudonymous ids, birth year only, no names, addresses, phone numbers,
  identifiers or free text. The id mapping stays in the EMR. Event dates are kept, so this is not proof
  of anonymity.
- Resource ids are stable across exports.
- Choose: all patients, a diagnosis group, or selected patients. Each export is audited.

## Re-import after an edit (checked in E4.4)

| App | Same batch name again | Corrected value | Added record | Record marked entered-in-error |
|---|---|---|---|---|
| Cohort, Case | Accepted, rows matched by id | Updated | Added | **Stays, with its old value** |
| Patterns | Refused (409) | Not applied | Not applied | Stays |

Limits:

- After any correction or removal, import into a **new batch** and use that one. This applies to all three apps.
- The same goes for a patient who no longer matches the export choice: an old Cohort or Case batch keeps them.
- Old batches keep old data until deleted in the app. Do not group an old and a new batch, or patients count twice.
- Ids stay the same only while the EMR database keeps its export key.
- Automatic refresh is not in scope.

## Analytics modules

Installed from the Marketplace inside each analytics app. The EMR only shows its own patient trends and
flags, and may list which Marketplace modules match a form.
