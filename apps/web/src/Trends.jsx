import { useEffect, useState } from 'react';
import { api } from './api.js';
import Flags from './Flags.jsx';

const W = 320;
const H = 100;

// only values in the form's unit share an axis; others stay in the table with their own unit
function Chart({ label, unit, points }) {
  const drawn = points.filter((p) => (p.unit || null) === unit);
  if (!drawn.length) return null;
  const xs = drawn.map((p) => Date.parse(p.date));
  const ys = drawn.map((p) => p.value);
  const place = (v, all, size) => {
    const min = Math.min(...all);
    const max = Math.max(...all);
    return max === min ? size / 2 : 6 + ((v - min) / (max - min)) * (size - 12);
  };
  const at = drawn.map((p, i) => [place(xs[i], xs, W), H - place(p.value, ys, H)]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`${label} trend${unit ? ` in ${unit}` : ''}`}>
      <polyline points={at.map((p) => p.join(',')).join(' ')} fill="none" stroke="currentColor" />
      {at.map(([x, y], i) => {
        const p = drawn[i];
        const title = <title>{`${p.date}: ${p.value} ${unit || ''}${p.reported ? ' (patient-reported)' : ''}`}</title>;
        // clinic values are filled dots; patient values are hollow diamonds, told apart without colour
        return p.reported
          ? <path key={i} d={`M${x} ${y - 5}l5 5l-5 5l-5-5z`} fill="Canvas" stroke="currentColor" strokeWidth="1.5">{title}</path>
          : <circle key={i} cx={x} cy={y} r="3">{title}</circle>;
      })}
    </svg>
  );
}

export default function Trends({ patientId, formId, version }) {
  const [series, setSeries] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    api(`/patients/${patientId}/trends/${encodeURIComponent(formId)}/${encodeURIComponent(version)}`)
      .then((b) => current && setSeries(b.series))
      .catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [patientId, formId, version]);

  return (
    <section aria-label="Trends">
      <h5>Trends</h5>
      {error && <p role="alert">{error}</p>}
      {series.every((s) => !s.points.length) && <p>No values yet.</p>}
      {series.filter((s) => s.points.length).map((s) => (
        <figure key={s.fieldId}>
          <figcaption>{s.label}{s.unit && ` (${s.unit})`}</figcaption>
          <Chart {...s} />
          {s.points.some((p) => p.reported) && <p><small>● clinic value · ◇ patient-reported</small></p>}
          <table>
            <thead><tr><th>Date</th><th>Value</th><th>Unit</th><th>Source</th></tr></thead>
            <tbody>
              {s.points.map((p, i) => (
                <tr key={i}><td>{p.date}</td><td>{p.value}</td><td>{p.unit || 'none'}{(p.unit || null) !== s.unit && ' (not charted)'}</td>
                  <td>{p.reported ? <em>◇ patient-reported</em> : 'clinic'}{p.flags?.length > 0 && <Flags flags={p.flags} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
      ))}
    </section>
  );
}
