// One entry per record kind: who may write it, and how input becomes columns and a minimal FHIR R4 resource.
const { bad, date, moment } = require('./values');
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
  }
};

module.exports = { KINDS };
