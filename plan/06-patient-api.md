# Patient API

The PHR and CIP are separate repos. They reach EMR data only through this API, never the database. The PHR
keeps its own copy of the patient's entries and tasks; CIP keeps no clinical record.

| Call | Does |
|---|---|
| Join | Exchange a one-time invite for a patient account |
| Tasks | List assigned fields with form version, frequency, dates |
| Submit | Send values; the EMR validates them and runs rules |
| History | The patient's own entries, from any channel |

Doctor side, in the EMR:

- Pick fields whose `audience` includes `phr`, set frequency, start and end, and stop them.
- See entries charted beside clinic values, visibly different, with rule flags.

Rules: a patient sees only their own data; every call is authenticated and audited; repeated submits do not
duplicate; clinician alert wording is never returned.
