# Limits and open decisions

## Limits

Demo data only until E16 passes. Passing tests does not make it clinically safe or legally compliant.
Product scope: [09-product](09-product.md).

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
| First users | One clinic, adult outpatient type 2 diabetes, then general OPD |
| Country pack | Not yet answered. E9 was built generic (2026-12-23); owner to name the country |
| Deployment | One facility per install, on a local server or private cloud |
| Patient-entered values in exports | Included, marked. The apps do not yet filter on the mark |
| Encryption at rest (E15.1) | Full-disk encryption on the database server (LUKS or BitLocker), checked at install. Only two-step secrets are encrypted by the app |
| Screen languages (E15.5) | English only until the owner names the country and languages; then move screen text into one file per language |
| Patient sign-in | Invite link plus password; no SMS at first |
