# Limits and open decisions

## First version leaves out

Billing, appointments, orders and lab interfaces, e-prescription, drug interaction checking, ABDM, FHIR SDC,
multiple hospitals, real patient data.

## Changes needed elsewhere

| Repo | Change |
|---|---|
| VCEI | Export `vcei-form/1` (P10) |
| Marketplace | Add `emr/forms/<id>/form.json` and `emr/manifest.json` with a checker; leave `fhir/` as it is |
| Case, Cohort, Patterns | None expected. Verify in E4 |

## Open decisions (proposed defaults)

| Question | Proposed |
|---|---|
| Stack | As in the overview |
| First users | One clinic, adult outpatient type 2 diabetes |
| Patient-entered values in exports | Included, marked. The apps do not yet filter on the mark |
| Patient sign-in | Invite link plus password; no SMS at first |
