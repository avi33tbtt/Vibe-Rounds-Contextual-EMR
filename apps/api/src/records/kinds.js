// One entry per record kind: who may write it, and how input becomes columns and a minimal FHIR R4 resource.
const { bad, text, date, moment } = require('./values');
const { concept } = require('./coding');

const CLASSES = ['AMB', 'IMP', 'EMER'];
const status = (system, code) => ({ coding: [{ system: `http://terminology.hl7.org/CodeSystem/${system}`, code }] });

const KINDS = {
  encounter: {
    resourceType: 'Encounter', roles: ['doctor', 'nurse'],
    async build(_db, input) {
      const type = input.type || 'AMB';
      if (!CLASSES.includes(type)) throw bad(`Visit type is one of: ${CLASSES.join(', ')}.`);
      const start = moment(input.start, 'Start') || new Date().toISOString();
      const end = moment(input.end, 'End');
      if (end && Date.parse(end) < Date.parse(start)) throw bad('The visit cannot end before it starts.');
      return {
        columns: { encounter_type: type, start_date: start, end_date: end },
        resource: {
          status: end ? 'finished' : 'in-progress',
          class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: type },
          period: { start, ...(end && { end }) }
        }
      };
    }
  },
  diagnosis: {
    resourceType: 'Condition', roles: ['doctor'],
    async build(db, input) {
      const coded = await concept(db, input.concept, 'Diagnosis');
      const onset = date(input.onset, 'Onset date');
      return {
        columns: { code: coded.code, code_system: coded.system, onset_date: onset },
        resource: {
          clinicalStatus: status('condition-clinical', 'active'),
          code: coded.json,
          ...(onset && { onsetDateTime: onset }),
          recordedDate: new Date().toISOString()
        }
      };
    }
  },
  observation: {
    resourceType: 'Observation', roles: ['doctor', 'nurse'],
    async build(db, input) {
      const coded = await concept(db, input.concept, 'Observation');
      const effective = moment(input.effective, 'Date') || new Date().toISOString();
      const raw = typeof input.value === 'string' ? input.value.trim() : input.value;
      if (raw === undefined || raw === null || raw === '') throw bad('A value is required.');
      const number = typeof raw === 'boolean' ? NaN : Number(raw);
      const unit = text(input.unit, 'Unit', { max: 50 });
      let value;
      if (Number.isFinite(number)) {
        value = { valueQuantity: { value: number, ...(unit && { unit, system: 'http://unitsofmeasure.org', code: unit }) } };
      } else if (unit) throw bad('Only a number has a unit.');
      else value = typeof raw === 'boolean' ? { valueBoolean: raw } : { valueString: text(raw, 'Value', { max: 500, required: true }) };
      return {
        columns: {
          code: coded.code, code_system: coded.system, value: Number.isFinite(number) ? number : null,
          unit, effective_date: effective
        },
        resource: { status: 'final', code: coded.json, effectiveDateTime: effective, ...value }
      };
    }
  },
  medication: {
    resourceType: 'MedicationStatement', roles: ['doctor'],
    async build(db, input) {
      const coded = await concept(db, input.concept, 'Medicine');
      const prescribed = moment(input.prescribed, 'Date') || new Date().toISOString();
      const dosage = text(input.dosage, 'Dose');
      return {
        columns: { medication_code: coded.code, prescribed_date: prescribed },
        resource: {
          status: 'active', medicationCodeableConcept: coded.json, effectiveDateTime: prescribed,
          ...(dosage && { dosage: [{ text: dosage }] })
        }
      };
    }
  },
  procedure: {
    resourceType: 'Procedure', roles: ['doctor', 'nurse'],
    async build(db, input) {
      const coded = await concept(db, input.concept, 'Procedure');
      const performed = moment(input.performed, 'Date') || new Date().toISOString();
      return {
        columns: { code: coded.code, performed_date: performed },
        resource: { status: 'completed', code: coded.json, performedDateTime: performed }
      };
    }
  },
  immunization: {
    resourceType: 'Immunization', roles: ['doctor', 'nurse'], patientKey: 'patient',
    async build(db, input) {
      const coded = await concept(db, input.concept, 'Vaccine');
      const occurred = moment(input.occurred, 'Date') || new Date().toISOString();
      return {
        columns: { vaccine_code: coded.code, occurrence_date: occurred },
        resource: { status: 'completed', vaccineCode: coded.json, occurrenceDateTime: occurred }
      };
    }
  },
  allergy: {
    resourceType: 'AllergyIntolerance', roles: ['doctor', 'nurse'], patientKey: 'patient',
    async build(db, input) {
      const coded = await concept(db, input.concept, 'Substance');
      const reaction = text(input.reaction, 'Reaction');
      const severity = input.severity || null;
      if (severity && !['mild', 'moderate', 'severe'].includes(severity)) throw bad('Severity is mild, moderate or severe.');
      if (severity && !reaction) throw bad('Give the reaction that the severity belongs to.');
      return {
        columns: { substance: coded.json.text, reaction, severity },
        resource: {
          clinicalStatus: status('allergyintolerance-clinical', 'active'),
          code: coded.json,
          recordedDate: new Date().toISOString(),
          ...(reaction && { reaction: [{ manifestation: [{ coding: [{ display: reaction }], text: reaction }], ...(severity && { severity }) }] })
        }
      };
    }
  }
};

module.exports = { KINDS };
