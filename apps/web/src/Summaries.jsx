import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { printOnly } from './print.js';

export default function Summaries({ patient }) {
  const [stays, setStays] = useState([]);
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const paper = useRef(null);
  useEffect(() => {
    api(`/inpatient/discharged/${patient.id}`).then((b) => setStays(b.stays)).catch((e) => setError(e.message));
  }, [patient.id]);
  const show = (id) => api(`/inpatient/${id}/summary`).then(setDoc).catch((e) => setError(e.message));
  const day = (value) => new Date(value).toLocaleDateString('en-CA');

  return (
    <div>
      {error && <p role="alert">{error}</p>}
      {stays.map((s) => <button type="button" key={s.id} onClick={() => show(s.id)}>Summary of {patient.name}, {day(s.dischargedAt)}</button>)}
      {doc && (
        <section aria-label="Discharge summary">
          <div ref={paper} style={{ whiteSpace: 'pre-wrap' }}>
            <h2>{doc.facility}</h2>
            <h3>Discharge summary</h3>
            <p>{doc.patient.name} · {doc.patient.mrn} · {doc.patient.gender} · born {doc.patient.birthDate}</p>
            <p>Admitted {day(doc.admittedAt)}, discharged {day(doc.dischargedAt)}</p>
            {doc.parts.map(([key, label]) => doc.summary[key] && <p key={key}><strong>{label}:</strong> {doc.summary[key]}</p>)}
            {doc.summary.openAtDischarge.orders.length > 0 && (
              <p><strong>Results pending at discharge:</strong> {doc.summary.openAtDischarge.orders.map((o) => o.display).join('; ')}</p>
            )}
            <p>Doctor: {doc.dischargedBy}</p>
            <p>Signature: ______________________</p>
            <p>Demo data only. Not for clinical use.</p>
          </div>
          <button type="button" onClick={() => printOnly(paper.current)}>Print summary</button>
          <button type="button" onClick={() => setDoc(null)}>Close</button>
        </section>
      )}
    </div>
  );
}
