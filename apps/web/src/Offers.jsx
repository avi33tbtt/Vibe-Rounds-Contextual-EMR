import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function Offers({ patientId, onOpen }) {
  const [offers, setOffers] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/patients/${patientId}/offers`).then((b) => setOffers(b.offers)).catch((e) => setError(e.message));
  }, [patientId]);

  const dismiss = (formId) => api(`/patients/${patientId}/offers/${encodeURIComponent(formId)}/dismiss`, {})
    .then(() => setOffers((list) => list.filter((o) => o.formId !== formId)), (e) => setError(e.message));

  if (error) return <p role="alert">{error}</p>;
  return offers.map((o) => (
    <p key={o.formId}>
      Form offered: <strong>{o.title}</strong> (recorded: {o.because.join(', ')}){' '}
      {o.installed
        ? <button type="button" onClick={() => onOpen(o)}>Open</button>
        : <em>in the Marketplace, not installed: ask an administrator. </em>}
      <button type="button" onClick={() => dismiss(o.formId)}>Dismiss</button>
    </p>
  ));
}
