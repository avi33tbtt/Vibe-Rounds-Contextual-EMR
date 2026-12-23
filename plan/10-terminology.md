# Terminology

Built on demo codes now. The owner adds real files where and when needed, with no code change.
Follows the Cohort app: `terminology.js` (demo set), `terminology-files.js` (loaders), optional test servers.

## Sources, in order of preference

1. Files loaded by the owner: SNOMED CT RF2, LOINC CSV, RxNorm RRF, ICD-10, generic `code,name[,parent]` CSV.
2. The bundled demo set (start from the Cohort app list). Representative codes, **not verified**.
3. Codes and names found in imported data.
4. Public test servers, off by default. Only the typed search text is sent, never patient data.

## Rules

- One concept service: search, look up, synonyms, descendants, maps. No module keeps its own code list.
- Real files go in `EMR_TERMINOLOGY_DIR` and are never committed. Record release, licence note, loader and date.
- A load is all or nothing. It can be replaced or removed.
- A saved coded value keeps system, code, display as shown, and source (`demo`, file release, data, server).
  Loading new files never rewrites old records.
- A concept that disappears or is retired stays readable; it is only hidden from new entry.
- Uncoded text is allowed and listed for later coding. The app never guesses a code.
- Local codes (price items, local tests) use a facility system URI and can be mapped later.
- Units use UCUM. Drug interaction data is a separate source: these code files do not provide it.
