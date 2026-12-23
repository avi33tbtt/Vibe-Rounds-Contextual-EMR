// Form inputs per record kind: [key, label, type, options]
export const KINDS = {
  encounter: { title: 'Visits', roles: ['doctor', 'nurse'], inputs: [['type', 'Type', 'select', ['AMB', 'IMP', 'EMER']]] },
  diagnosis: { title: 'Diagnoses', roles: ['doctor'], inputs: [['concept', 'Diagnosis', 'concept'], ['onset', 'Onset', 'date']] }
};

export function summary(r) {
  const concept = r.code || r.vaccineCode || r.medicationCodeableConcept;
  const value = r.valueQuantity ? `${r.valueQuantity.value} ${r.valueQuantity.unit || ''}` : r.valueString ?? r.valueBoolean ?? '';
  const when = r.period?.start || r.onsetDateTime || r.effectiveDateTime || r.performedDateTime || r.occurrenceDateTime || r.recordedDate || r.authoredOn || '';
  return [concept?.text || r.class?.code, String(value), when.slice(0, 10)].filter(Boolean).join(' · ');
}
