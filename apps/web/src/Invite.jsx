import { useState } from 'react';
import { api } from './api.js';

export default function Invite({ patientId }) {
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState('');
  const make = () => api(`/patients/${patientId}/invite`, {}).then(setInvite, (e) => setError(e.message));

  return (
    <p>
      <button type="button" onClick={make}>New patient invite</button>
      {invite && <> Give this code to the patient; it works once, until {invite.expiresAt.slice(0, 10)}: <code>{invite.code}</code></>}
      {error && <span role="alert"> {error}</span>}
    </p>
  );
}
