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

## Import behaviour to check (E4)

| App | Note |
|---|---|
| Cohort, Case | Re-importing the same ids updates rows. A record removed in the EMR stays in an old batch |
| Patterns | Refuses a batch name that already has tables, so each export uses a new name |

To drop removed records, import into a new batch. Automatic refresh is not in scope.

## Analytics modules

Installed from the Marketplace inside each analytics app. The EMR only shows its own patient trends and
flags, and may list which Marketplace modules match a form.
