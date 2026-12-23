# Limits

**Demo data only. Not for clinical use** until the gates in E16 pass.

## Not built (read from the code, so no test)

| Missing | Planned |
|---|---|
| Multi-factor sign-in, encryption at rest, independent security test | E15 |
| Screen to add, disable or reset staff users; password change | E14 |
| Audit of every read: opening a patient, exports and patient app calls are logged; reading their records is not | not scheduled |
| Request rate limits beyond the account lock. The lock can be used to shut a known user out for 15 minutes | E15 |
| Security response headers (content security policy and others) | E15 |
| Automatic backups, monitoring, alerts | E15 |
| Offline use | E15 |

## Clinical

- Form rules and limits are demo values, shown as drafts until reviewed.
- Terminology is a small unverified demo set unless real files are loaded.
- Units are not converted. Another unit is stored as entered and flagged (`responses`).
- Patient-reported values are not checked by the clinic. They are marked in records, charts and exports
  (`patient-data`, `patient-charts`). The analytics apps do not filter on the mark.
- There is no alert to a clinician when a patient sends a critical value; it shows only when the patient is opened.

## Scale and recovery

One facility per install. No load test has been run. Restore was tried once on one machine
([deploy](deploy.md)).
