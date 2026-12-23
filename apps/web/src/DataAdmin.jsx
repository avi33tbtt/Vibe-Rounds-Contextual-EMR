import { useState } from 'react';
import { api } from './api.js';

export default function DataAdmin() {
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const run = async (write) => {
    setError('');
    try { setResult(await api('/data/patients', { csv, write })); } catch (err) { setError(err.message); }
  };

  const download = async () => {
    setError('');
    try {
      const res = await fetch('/api/data/export', { method: 'POST' });
      if (!res.ok) throw new Error('Export failed.');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await res.blob());
      link.download = 'emr-full.ndjson';
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) { setError(err.message); }
  };

  return (
    <section>
      <h2>Import and full export</h2>
      {error && <p role="alert">{error}</p>}
      <label>Patients CSV (name, gender, birthDate, age, phone, address)
        <input type="file" accept=".csv,text/csv" onChange={async (e) => { setResult(null); setCsv(e.target.files[0] ? await e.target.files[0].text() : ''); }} />
      </label>
      <button type="button" disabled={!csv} onClick={() => run(false)}>Check only</button>{' '}
      <button type="button" disabled={!result || result.errors.length > 0 || result.written > 0} onClick={() => run(true)}>Import</button>
      {result && (
        <>
          <p>{result.rows} rows, {result.errors.length} with errors, {result.written} written.</p>
          <ul>{result.errors.map((e) => <li key={e.row}>Row {e.row}: {e.error}</li>)}</ul>
        </>
      )}
      <p>The full export names patients. Keep the file as safe as the database.</p>
      <button type="button" onClick={download}>Download everything</button>
    </section>
  );
}
