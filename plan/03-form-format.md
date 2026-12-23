# Form file: `vcei-form/1`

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
