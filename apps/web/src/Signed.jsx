import { useState } from 'react';
import { api } from './api.js';

const PARTS = [['complaint', 'Complaint'], ['history', 'History'], ['examination', 'Examination'], ['plan', 'Plan']];

export default function Signed({ path }) {
  const [versions, setVersions] = useState(null);
  const [error, setError] = useState('');
  const show = () => api(`${path}/versions`).then((b) => setVersions(b.versions)).catch((e) => setError(e.message));

  return (
    <div>
      <p><strong>Signed.</strong> Changes are saved as amendments; signed text is kept. <button type="button" onClick={show}>Signed versions</button> {error}</p>
      {versions?.map((v) => (
        <section key={v.version} aria-label={`Version ${v.version}`}>
          <p>Version {v.version}, {v.signedBy}, {new Date(v.signedAt).toLocaleString()}{v.reason && ` — ${v.reason}`}</p>
          <ul>
            {PARTS.filter(([key]) => v.content[key]).map(([key, label]) => <li key={key}>{label}: {v.content[key]}</li>)}
            {Object.entries(v.content.vitals).map(([key, value]) => <li key={key}>{key}: {value}</li>)}
            {v.content.problems.map((name, i) => <li key={`${name}|${i}`}>Problem: {name}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
