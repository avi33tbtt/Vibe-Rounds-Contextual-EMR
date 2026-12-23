export default function SafetyChecks({ checks, reasons, onReason }) {
  if (!checks) return <p>Checking…</p>;
  return (
    <section aria-label="Safety checks">
      <p><strong>DEMO safety data.</strong> Source: {checks.source.name}. {checks.source.note}</p>
      {!checks.warnings.length && <p>No warning from this list. That does not mean the prescription is safe.</p>}
      {checks.warnings.map((w) => (
        <div key={w.key}>
          <p role="alert">Warning ({w.type}): {w.message}</p>
          <label>Reason to prescribe anyway <input value={reasons[w.key] || ''} maxLength={500} onChange={(e) => onReason(w.key, e.target.value)} /></label>
        </div>
      ))}
      {checks.unchecked.length > 0 && <p>Not checked, because the list does not know them: {checks.unchecked.join(', ')}.</p>}
    </section>
  );
}
