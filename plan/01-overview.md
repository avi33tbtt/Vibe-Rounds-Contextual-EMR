# Overview

## Idea

An EMR whose entry screens follow the patient's context. While a doctor records data, the EMR offers forms
that fit (for example a diabetes form after a diabetes diagnosis). The doctor can assign fields to the
patient and see the entries charted. Data leaves as FHIR files that the analytics apps import.

Configurable forms are not new in EMRs. What this adds is one chain: context to form to patient entry to
analytics.

## Parts in this repo

| Part | Job |
|---|---|
| `apps/api` | Sign-in, records, forms, assignments, patient API, export, audit |
| `apps/web` | Patient list, encounter entry, contextual forms, charts, assignment, form library |
| `packages/core` | Form format, validation, rules, calculations (shared, tested) |
| `db/migrations` | EMR database |

Proposed stack: Node 22, Express, PostgreSQL, React with Vite (as in the Patterns app).

## Linked repos

| Repo | Link to the EMR |
|---|---|
| [VCEI](https://github.com/avi33tbtt/VibeRounds-Clinical-Extension-Infrastructure-VCEI) | Makes form files |
| [Marketplace](https://github.com/avi33tbtt/Vibe-Rounds---Marketplace) | Holds forms and analytics modules |
| [PHR](https://github.com/avi33tbtt/Vibe-Rounds---PHR) (later) | Patient app, uses the patient API |
| [CIP](https://github.com/avi33tbtt/Vibe-Rounds---CIP) (later) | Chat entry, uses the patient API |
| Case, Cohort, Patterns apps | Import exported FHIR files. No connection to the EMR |
