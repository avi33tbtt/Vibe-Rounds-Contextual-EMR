// Form inputs per record kind: [key, label, type, options]
export const KINDS = {
  encounter: { title: 'Visits', roles: ['doctor', 'nurse'], inputs: [['type', 'Type', 'select', ['AMB', 'IMP', 'EMER']]] },
  diagnosis: { title: 'Diagnoses', roles: ['doctor'], inputs: [['concept', 'Diagnosis', 'concept'], ['onset', 'Onset', 'date']] },
  observation: { title: 'Observations', roles: ['doctor', 'nurse'], inputs: [['concept', 'Test or sign', 'concept'], ['value', 'Value', 'text'], ['unit', 'Unit', 'text'], ['effective', 'Date', 'date']] },
  medication: { title: 'Medicines', roles: ['doctor'], inputs: [['concept', 'Medicine', 'concept'], ['dosage', 'Dose', 'text'], ['prescribed', 'Date', 'date']] },
  procedure: { title: 'Procedures', roles: ['doctor', 'nurse'], inputs: [['concept', 'Procedure', 'concept'], ['performed', 'Date', 'date']] },
  immunization: { title: 'Immunisations', roles: ['doctor', 'nurse'], inputs: [['concept', 'Vaccine', 'concept'], ['occurred', 'Date', 'date']] },
  allergy: { title: 'Allergies', roles: ['doctor', 'nurse'], inputs: [['concept', 'Substance', 'concept'], ['reaction', 'Reaction', 'text'], ['severity', 'Severity', 'select', ['', 'mild', 'moderate', 'severe']]] }
};

export function summary(r) {
  const concept = r.code || r.vaccineCode || r.medicationCodeableConcept;
  const value = r.valueQuantity ? `${r.valueQuantity.value} ${r.valueQuantity.unit || ''}` : r.valueString ?? r.valueBoolean ?? '';
  const when = r.period?.start || r.onsetDateTime || r.effectiveDateTime || r.performedDateTime || r.occurrenceDateTime || r.recordedDate || r.authoredOn || '';
  const reported = r.meta?.tag?.some((t) => t.code === 'patient-reported') && '◇ patient-reported';
  return [concept?.text || r.class?.code, String(value), when.slice(0, 10), reported].filter(Boolean).join(' · ');
}
