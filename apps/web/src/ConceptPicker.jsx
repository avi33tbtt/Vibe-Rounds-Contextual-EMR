import { useEffect, useState } from 'react';
import { api } from './api.js';

// value is { system, code, label } for a picked code, or { text } when left uncoded
export default function ConceptPicker({ label, value, onChange, required = true }) {
  const [found, setFound] = useState([]);
  const typed = value?.code ? '' : value?.text || '';

  useEffect(() => {
    let current = true;
    if (typed.trim().length < 2) { setFound([]); return undefined; }
    api(`/concepts?q=${encodeURIComponent(typed)}`)
      .then((body) => current && setFound(body.concepts.slice(0, 8)))
      .catch(() => current && setFound([]));
    return () => { current = false; };
  }, [typed]);

  return (
    <span>
      <label>{label} <input value={value?.code ? value.label : typed} onChange={(e) => onChange(e.target.value ? { text: e.target.value } : undefined)} required={required} /></label>
      {value?.code ? <code>{value.code}</code> : typed && <em> uncoded</em>}
      {found.map((c) => (
        <button type="button" key={`${c.source}|${c.system}|${c.code}`}
          onClick={() => onChange({ system: c.system, code: c.code, label: c.display })}>
          {c.display} ({c.code}){c.sourceKind === 'demo' && ' [demo]'}
        </button>
      ))}
    </span>
  );
}
