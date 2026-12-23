import { useEffect, useState } from 'react';
import { api } from './api.js';
import Flags from './Flags.jsx';
import Trends from './Trends.jsx';

// what the patient sent, with the charts of the forms it came from
export default function Reported({ patientId }) {
  const [entries, setEntries] = useState([]);
  const [forms, setForms] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    Promise.all([api(`/patients/${patientId}/reported`), api(`/patients/${patientId}/assignments`)])
      .then(([reported, assigned]) => {
        if (!current) return;
        setEntries(reported.entries);
        setForms([...new Map(assigned.assignments.map((a) => [`${a.formId}|${a.version}`, a])).values()]);
      })
      .catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [patientId]);

  if (error) return <p role="alert">{error}</p>;
  if (!entries.length) return null;
  return (
    <section aria-label="Patient-reported values">
      <h4>◇ Patient-reported values</h4>
      <p><small>Sent by the patient; not measured or checked by the clinic.</small></p>
      <table>
        <thead><tr><th>Date</th><th>Item</th><th>Value</th><th>Flags</th></tr></thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <td>{e.date}</td><td>{e.label}</td><td>{String(e.value)} {e.unit}</td>
              <td>{e.flags.length > 0 && <Flags flags={e.flags} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {forms.map((f) => <Trends key={`${f.formId}|${f.version}`} patientId={patientId} formId={f.formId} version={f.version} />)}
    </section>
  );
}
