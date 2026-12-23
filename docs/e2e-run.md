# End-to-end run

2026-12-23, `tools/e2e-run.js` against a running API on a fresh `npm run seed:demo` database (one machine, over
HTTP, screens not clicked). Repeat: `EMR_PASSWORD=... node tools/e2e-run.js http://127.0.0.1:3000`.

1. Doctor signs in.
2. Registers a synthetic patient (MRN1004).
3. Records type 2 diabetes.
4. Is offered "Type 2 diabetes monitoring" 0.1.0 because of that diagnosis.
5. Fills it: 6 records saved, BMI 27.3 worked out, 1 draft warning on glucose.
6. Asks for daily fasting glucose and makes an invite.
7. Patient joins, sees the task and sends 142 mg/dL.
8. Doctor sees both values on one trend, the second marked patient-reported.
9. Exports de-identified: 1 patient, 1 condition, 7 observations (1 patient-reported); no name or id.

Import of an export into the analytics apps was checked separately in E4 and not repeated here.
A patient value sent with a date only is charted at the start of that day, so it can appear before a clinic value
taken the same day.
