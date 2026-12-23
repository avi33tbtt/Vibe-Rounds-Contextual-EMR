# Vibe Rounds Contextual EMR: plan

**Prototype. Synthetic data only. Not for clinical use.** Nothing here is built or clinically reviewed.

## 1. Idea

An EMR whose entry screens follow the patient's context. While a doctor records data, the EMR offers forms
that fit (for example a diabetes form after a diabetes diagnosis). Forms come from a file made by
[VCEI Studio](https://github.com/avi33tbtt/VibeRounds-Clinical-Extension-Infrastructure-VCEI) or from the
[Marketplace](https://github.com/avi33tbtt/Vibe-Rounds---Marketplace). The doctor can assign fields to the
patient, who fills them in a PHR app; the doctor sees them charted. Records feed the analytics apps.

Configurable forms are not new in EMRs. What this project adds is one chain: context to form to patient
entry to analytics, on one shared table layout.

## 2. Parts

| Part | Job |
|---|---|
| `apps/api` | One server: sign-in, records, forms, assignments, projector, audit |
| `apps/doctor` | Patient list, encounter entry, contextual forms, charts, assignment, form library |
| `apps/patient` | PHR: assigned tasks, entry, own history (phone first) |
| `packages/core` | Form format, validation, rules, calculations (shared, tested) |
| `db/migrations` | Private EMR schema and the shared feed tables |

Proposed stack: Node 22, Express, PostgreSQL, React with Vite (as in the Patterns app).

## 3. Data: two layers

| Layer | Where | Holds | Who reads |
|---|---|---|---|
| Private record | schema `emr` | Identity, accounts, encounters, records, forms, responses, assignments, audit | EMR only |
| Analytics feed | `public.fhir_*_emr` | De-identified rows | Analytics apps |

The EMR is the only writer of the feed. The batch suffix `emr` is already reserved: the Cohort and Case apps
refuse import and delete on it (`FHIR_EMR_INTEGRATION.md` in each).

Feed rules:

- Same columns as the other apps: `patient`, `encounter`, `observation`, `diagnosis`, `procedure`,
  `immunization`, `medication`, `allergy`, plus `organization`, `coverage`, `eob` (may stay empty).
  Copy the DDL from Case `server.js` (`batchDdl`) and Patterns `shared-tables.js`; test that they match.
- `json_content` holds a minimal FHIR R4 resource, because the apps read it. No SDC is involved.
- Pseudonymous `patient_id` (letters, digits, `.`, `-`; max 64). The mapping stays in `emr`.
- No names, addresses, phone numbers, identifiers or free text. Birth date is year only (stored as 1 January).
- Codes: LOINC for labs and vital signs, RxNorm for drugs, SNOMED CT for the rest.
- Blood pressure also written as component rows the apps can read, counted once.
- A corrected or cancelled record updates or removes its feed row.
- The read-only analytics role gets SELECT on the feed tables and nothing in schema `emr`.
- Event dates are kept, so the feed is not proof of anonymity. Real data needs a separate privacy review.

## 4. Form file: `vcei-form/1`

Plain JSON, not FHIR SDC. VCEI exports it; the EMR imports it. Draft shape (fixed in E0):

```json
{
  "format": "vcei-form/1",
  "id": "dm2-monitoring",
  "version": "0.1.0",
  "status": "draft",
  "title": "Type 2 diabetes monitoring",
  "contexts": [{ "system": "http://snomed.info/sct", "code": "44054006" }],
  "sections": [{
    "id": "glycaemia",
    "title": "Glycaemia",
    "fields": [{
      "id": "fpg", "label": "Fasting glucose",
      "code": { "system": "http://loinc.org", "code": "1558-6" },
      "record": "Observation", "type": "decimal", "unit": "mg/dL",
      "audience": ["emr", "phr"], "importance": "critical", "chart": "trend",
      "rules": [{ "op": "<", "value": 54, "level": "critical", "message": "Demo limit", "source": null, "reviewedBy": null }]
    }]
  }]
}
```

Also: `options` for choices; `showWhen` (`field`, `op`, `value`) for skip logic; `calculate` from a fixed
list (start with BMI). A form file is data only: nothing in it is executed as code.

Import checks format, version and checksum, and refuses unknown fields. A new version never changes old
responses. Unreviewed rules are labelled as drafts on screen. A unit mismatch is reported, never converted.

## 5. Contextual entry

1. The doctor records a diagnosis, complaint or medicine.
2. The EMR matches its code against `contexts` of installed forms, then of a locally cached Marketplace index.
   Patient codes are never sent out.
3. It offers the form. The doctor accepts or dismisses it; nothing opens or saves by itself.
4. Fields with a recent value show it with date and source. It is not saved again unless re-entered.
5. Two forms asking for the same code show one field.

## 6. Patient app (PHR)

- The doctor picks fields whose `audience` includes `phr`, with frequency, start and end, and can stop them.
- The patient joins with a one-time invite and sees only their own data and tasks.
- Patient entries are marked as patient-reported, in both the private record and the feed.
- The doctor sees them charted beside clinic values, visibly different, with rule flags.
- The patient screen says entries are not watched live and tells them to seek care for urgent problems.
  Clinician alert wording is not shown to the patient.

## 7. Analytics

| Need | How |
|---|---|
| Trends and flags while treating | Charts inside the EMR, from the private record |
| One patient, deeper | Link to Case app: `<CASE_APP_URL>/#handoff=batch:emr&ids=<pseudonym>` |
| Cohorts | Cohort app, on the same database, reads batch `emr` |
| Patterns | Needs a change in that app (below) |
| New disease analytics | Installed from the Marketplace inside the Case and Cohort apps |

The EMR lists which Marketplace pathways and modules match a form and links to the app that runs them.
It does not run them itself: the definitions need those apps' engines.

## 8. Changes needed in other repos

| Repo | Change |
|---|---|
| VCEI | Export `vcei-form/1` and publish it (VCEI phase P10) |
| Marketplace | Add `emr/forms/<id>/form.json` and `emr/manifest.json`, with a checker. Leave `fhir/` as it is |
| Case, Cohort | Expected none. Verify against EMR rows (E4) |
| Patterns | It lists only batches it imported. Add "connect existing batch" and refresh for `emr` |

## 9. Phases

| Phase | Build | Done when |
|---|---|---|
| E0 | Skeleton, CI, `vcei-form/1` schema, hand-made DM2 form | Sample passes; bad samples fail |
| E1 | Sign-in, roles, audit, patients, encounters, core records | A synthetic visit can be recorded |
| E2 | Projector and feed tables | Column match test; no identifiers in feed; read-only role cannot read `emr` |
| E3 | Import a form file, render, save, rules, calculations | DM2 form saves records and flags values |
| E4 | Run Case and Cohort apps on the feed | Both show a synthetic EMR patient; counts agree |
| E5 | Context matching and Marketplace install | A diabetes diagnosis offers the DM2 form |
| E6 | PHR app, invite, assignment, doctor charts | A patient entry appears charted for the doctor |
| E7 | Analytics links, Patterns batch | Handoff opens the right patient |
| E8 | Deploy with synthetic demo data, backup, limits doc | Demo runs end to end |

VCEI P10 can run beside E0 to E3; E5 needs it and the Marketplace change.

## 10. First version leaves out

Billing, appointments, orders and lab interfaces, e-prescription, drug interaction checking, ABDM, FHIR SDC,
multiple hospitals, chat entry, real patient data.

## 11. Open decisions (proposed defaults)

| Question | Proposed |
|---|---|
| One database for EMR and analytics | Yes, separate schema and roles |
| Stack | As in section 2 |
| First users | One clinic, adult outpatient type 2 diabetes |
| Patient entries in cohort analytics | Included, marked as patient-reported. The apps do not yet filter on the mark |
| Patient sign-in | Invite link plus password; no SMS at first |

## 12. Next step

Create tracker files (`AGENT.md`, `tracker/STATUS.md`, one file per phase), then start E0.
