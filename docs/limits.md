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
- Safety checks use a short demo list (`apps/api/data/demo-safety.json`): no dose, age, kidney or pregnancy
  checks, and only the pairs and the one allergy group listed. They run when a prescription is issued, not when a
  medicine or an allergy is typed into the record lists (`safety-checks`).
- A prescribed medicine stays current until its days run out; one recorded without days stays current.
- Attached files are not scanned for malware and are held in the database, so backups grow with them. 5 MB each.
- Units are not converted. Another unit is stored as entered and flagged (`responses`).
- Patient-reported values are not checked by the clinic. They are marked in records, charts and exports
  (`patient-data`, `patient-charts`). The analytics apps do not filter on the mark.
- There is no alert to a clinician when a patient sends a critical value; it shows only when the patient is opened.

## Scale and recovery

One facility per install. No load test has been run. Restore was tried once on one machine
([deploy](deploy.md)).

## Orders and results (E11)

- Reference and critical limits are a small demo set of adult values. They are not verified and ignore age and sex.
- A number in a unit other than the listed one is refused. Nothing is converted.
- There is no laboratory role, and the doctor who entered a result may also verify it.
- A verified lab result has no correction screen of its own; mark the observation entered-in-error under records.
- The critical inbox is shared by all doctors and nurses. Nothing is sent by message or phone.

## Inpatient (E12)

- There are no dose times or reminders. A dose nobody records is not reported as missed.
- A wrong administration entry cannot be changed or struck out.
- A second "given" for the same order within 30 minutes is refused.
- A patient can be discharged with open orders or critical results, after the doctor has been shown them.
- Days on the fluid chart follow the server's time zone, or `EMR_TIME_ZONE`.

## Billing (E13)

- Charges are made when the front desk or an administrator asks, not automatically. A cancelled order's charge is voided at the next request.
- No prices are shipped, and there is no currency or tax yet; those belong in a country pack.
- The front desk sees the names of ordered tests in order to bill them.
- Claims use one generic layout, `emr-claim/1`. It is not accepted by any real insurer as it stands.
- Pharmacy: there is no pharmacist role yet; nurses and administrators dispense. The quantity is typed, not worked out from the
  prescription, and dispensing creates no charge. Stock is matched by code, or by exact name when there is no code.
