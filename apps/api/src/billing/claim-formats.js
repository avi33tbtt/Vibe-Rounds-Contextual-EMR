// Claim layouts. Only a generic one exists; a country pack adds real ones here under its own name.
const FORMATS = {
  'emr-claim/1': ({ facility, patient, policy, invoice, diagnoses }) => ({
    format: 'emr-claim/1',
    facility,
    patient: { mrn: patient.mrn, name: patient.name, gender: patient.gender, birthDate: patient.birthDate },
    insurer: policy.insurer,
    memberNumber: policy.memberNumber,
    invoice: { number: invoice.id, date: invoice.day, lines: invoice.lines.map((l) => ({ description: l.description, amount: l.amount })), total: invoice.total },
    diagnoses
  })
};

module.exports = { FORMATS };
