const FLAGS = { low: 'Low', high: 'High', 'critical-low': 'CRITICAL LOW', 'critical-high': 'CRITICAL HIGH' };

export default function ResultLine({ result }) {
  if (!result) return null;
  const range = result.low !== null || result.high !== null ? ` (range ${result.low ?? ''} to ${result.high ?? ''}, demo)` : '';
  return (
    <span className="result">
      {result.value} {result.unit}{range} {FLAGS[result.flag] && <strong className={`flag ${result.flag}`}>{FLAGS[result.flag]}</strong>}
      {result.withdrawn ? <em> Withdrawn from the record</em>
        : result.final ? <span> Verified by {result.verifiedBy}</span> : <em> Unverified, not final</em>}
    </span>
  );
}
