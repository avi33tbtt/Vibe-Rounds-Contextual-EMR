import { useRef } from 'react';
import { printOnly } from './print.js';

export default function PrescriptionPaper({ facility, patient, prescription, onClose }) {
  const paper = useRef(null);
  return (
    <section aria-label="Printed copy">
      <div ref={paper}>
        <h2>{facility}</h2>
        <p>Prescription no. {prescription.id} · {new Date(prescription.issuedAt).toLocaleDateString('en-CA')}</p>
        <p>{patient.name} · {patient.mrn} · {patient.gender} · born {patient.born}</p>
        <ol>
          {prescription.items.map((i) => <li key={i.recordId}><strong>{i.medicine}</strong><br />{i.text}</li>)}
        </ol>
        <p>Prescriber: {prescription.prescribedBy}</p>
        <p>Signature: ______________________</p>
        <p>Demo data only. Not for clinical use.</p>
      </div>
      <button type="button" onClick={() => printOnly(paper.current)}>Print prescription</button>
      <button type="button" onClick={onClose}>Close</button>
    </section>
  );
}
