# Narrative (free text) records

Demo data only. Added 2026-12-27.

## What exists
- A form field of type `text`: 500 characters, tied to a `record` kind, saved as `Observation.valueString`.
- Visit notes: complaint, history, examination, plan (5000 characters each), doctor only, signed.
- The export drops all of it: notes are not exported and text values are masked.

## What is missing
A free narrative about a patient or case that is its own FHIR element, with or without a visit or form.

## Design
- FHIR R4 `DocumentReference`: `status` current, `subject`, `date`, `author`, optional `context.encounter`,
  `content[0].attachment` = `text/plain; charset=utf-8`, base64 data. Up to 20,000 characters.
- `type`: a title in `type.text`. A code only if picked from loaded terminology; never guessed.
- Written by doctors and nurses. A correction keeps the old text; "entered in error" hides it, as for other records.
- New table `narrative`. It must be covered by patient merge, full export, backup checks and audit
  (the audit holds ids, never the text).
- Shown as plain text, never as HTML.

## Privacy
Free text can hold names, places and phone numbers, and no automatic cleaning is reliable. The analytics
export keeps leaving it out. Including it is the owner's decision (E17.5) and would be off by default.

## Analytics apps
None of Case, Cohort or Patterns reads `DocumentReference` today. Recording comes first; reading it there
(for example V1 text matching) needs its own tasks in those apps.
