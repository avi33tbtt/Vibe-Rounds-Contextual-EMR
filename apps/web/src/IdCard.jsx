import { useRef, useState } from 'react';
import { api } from './api.js';
import { printOnly } from './print.js';
import './id-card.css';

export default function IdCard({ patientId }) {
  const [card, setCard] = useState(null);
  const [error, setError] = useState('');
  const paper = useRef(null);
  const show = () => api(`/patients/${patientId}/card`).then((b) => setCard(b.card)).catch((e) => setError(e.message));

  if (!card) return <p><button type="button" onClick={show}>ID card</button> {error}</p>;
  return (
    <section aria-label="ID card">
      <div className="id-card" ref={paper}>
        <strong>{card.facility}</strong>
        <span className="id-number">{card.number}</span>
        <span>{card.name}</span>
        <span>{card.gender} · born {card.born}</span>
      </div>
      <button type="button" onClick={() => printOnly(paper.current)}>Print card</button>
      <button type="button" onClick={() => setCard(null)}>Close</button>
    </section>
  );
}
