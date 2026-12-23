import { useState } from 'react';
import { api } from './api.js';

const today = () => new Date().toISOString().slice(0, 10);

function Table({ title, rows, columns }) {
  return (
    <>
      <h3>{title}</h3>
      {rows.length === 0 ? <p>Nothing in these days.</p> : (
        <table>
          <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{columns.map((c) => <td key={c}>{r[c]}</td>)}</tr>)}</tbody>
        </table>
      )}
    </>
  );
}

export default function Reports() {
  const [span, setSpan] = useState({ from: `${today().slice(0, 7)}-01`, to: today() });
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const set = (key) => (e) => setSpan({ ...span, [key]: e.target.value });
  const show = (e) => {
    e.preventDefault();
    setError('');
    api(`/reports?from=${span.from}&to=${span.to}`).then(setReport).catch((err) => setError(err.message));
  };

  return (
    <section>
      <h2>Reports</h2>
      <form onSubmit={show}>
        <label>From <input type="date" value={span.from} onChange={set('from')} required /></label>
        <label>To <input type="date" value={span.to} onChange={set('to')} required /></label>
        <button>Show</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <Table title="Operational" rows={report.operational} columns={['group', 'item', 'count']} />
          <Table title="Diagnoses (patients)" rows={report.diagnoses} columns={['code', 'name', 'gender', 'ageBand', 'patients']} />
          <Table title="Immunisations (doses)" rows={report.immunisations} columns={['code', 'name', 'doses']} />
        </>
      )}
    </section>
  );
}
