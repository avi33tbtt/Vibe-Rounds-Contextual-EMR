# Product scope

A complete EMR for real clinic and hospital use, built and tested on demo data until the go-live gates pass.
Contextual forms stay the thing that sets it apart.

| Area | Includes | Phase |
|---|---|---|
| Terminology | Demo codes, loaders for real files, code search | E8 |
| Front desk | Registration, duplicates and merge, appointments, queue | E9 |
| Consultation | History, vitals, notes, diagnoses, templates, signing, documents | E1, E2, E10 |
| Prescribing | Prescriptions, allergy, duplicate and interaction checks, printing | E10 |
| Orders and results | Lab and imaging orders, specimens, results, critical value follow-up | E11 |
| Inpatient | Beds, admission, nursing chart, medicine administration, discharge | E12 |
| Billing and pharmacy | Price list, invoices, payments, insurance claims, dispensing, stock | E13 |
| Administration | Facility setup, users, permissions, reports, data import and export | E14 |
| Production | Security, backup, monitoring, offline and slow network, languages | E15 |
| Go-live | Clinical safety review, legal check, pilot, training, support | E16 |

## Product rules

- Each screen works by keyboard and on a tablet; a routine follow-up visit is the speed test.
- Signed records are never edited in place. Amendments keep the earlier text.
- A module can be switched off per facility (a small clinic needs no inpatient module).
- Country rules (identifiers, tax, insurance, mandatory reports) live in a country pack, not in core code.
- Every safety check states its data source. Demo safety data is labelled on screen as demo.

## Later, not in this plan

Device and analyser interfaces, image viewing (PACS), operating theatre, blood bank, HR and accounting.
