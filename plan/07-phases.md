# Phases

| Phase | Build | Done when |
|---|---|---|
| E0 | Skeleton, CI, `vcei-form/1` schema, hand-made DM2 form | Sample passes; bad samples fail |
| E1 | Sign-in, roles, audit, patients, encounters, core records | A synthetic visit can be recorded |
| E2 | Import a form file, render, save, rules, calculations | DM2 form saves records and flags values |
| E3 | FHIR export | No identifiers in the file; column mapping test passes |
| E4 | Import the export into Case, Cohort, Patterns | All three show the patients; counts agree |
| E5 | Context matching and Marketplace install | A diabetes diagnosis offers the DM2 form |
| E6 | Patient API, assignment, doctor charts | A test client's entry appears charted |
| E7 | Deploy with synthetic data, backup, limits doc | Demo runs end to end |

VCEI P10 can run beside E0 to E2; E5 needs it and the Marketplace change. The PHR starts after E6, CIP later.
