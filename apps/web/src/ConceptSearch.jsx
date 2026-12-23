import { useEffect, useState } from 'react';

export default function ConceptSearch() {
  const [q, setQ] = useState('');
  const [result, setResult] = useState({ concepts: [], error: '' });

  useEffect(() => {
    if (!q.trim()) return setResult({ concepts: [], error: '' });
    const abort = new AbortController();
    fetch(`/api/concepts?${new URLSearchParams({ q })}`, { signal: abort.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.status))))
      .then((body) => setResult({ concepts: body.concepts, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setResult({ concepts: [], error: 'Search is not available' });
      });
    return () => abort.abort();
  }, [q]);

  return (
    <section>
      <label>
        Search terms <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {result.error && <p role="alert">{result.error}</p>}
      <ul>
        {result.concepts.map((c) => (
          <li key={`${c.source}|${c.system}|${c.code}`}>
            {c.display} <code>{c.code}</code> {c.category}
            {c.sourceKind === 'demo' && <strong> [demo]</strong>}
          </li>
        ))}
      </ul>
    </section>
  );
}
