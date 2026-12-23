import { useRef } from 'react';
import { printOnly } from './print.js';

const LISTS = [['problems', 'Problems'], ['medicines', 'Medicines'], ['allergies', 'Allergies']];

export default function LetterPaper({ facility, patient, letter, onClose }) {
  const paper = useRef(null);
  const c = letter.content;
  return (
    <section aria-label="Letter to print">
      <div ref={paper} style={{ whiteSpace: 'pre-wrap' }}>
        <h2>{facility}</h2>
        <h3>{letter.kind === 'referral' ? `Referral to ${c.to}` : 'Medical certificate'}</h3>
        <p>No. {letter.id} · {new Date(letter.writtenAt).toLocaleDateString('en-CA')}</p>
        <p>{patient.name} · {patient.mrn} · {patient.gender} · born {patient.born}</p>
        <p>{letter.kind === 'referral' ? c.reason : c.statement}</p>
        {c.from && <p>From {c.from}{c.to && ` to ${c.to}`}</p>}
        {letter.kind === 'referral' && LISTS.map(([key, title]) => <p key={key}><strong>{title}:</strong> {c[key].join('; ') || 'none recorded'}</p>)}
        <p>Doctor: {letter.writtenBy}</p>
        <p>Signature: ______________________</p>
        <p>Demo data only. Not for clinical use.</p>
      </div>
      <button type="button" onClick={() => printOnly(paper.current)}>Print letter</button>
      <button type="button" onClick={onClose}>Close</button>
    </section>
  );
}
