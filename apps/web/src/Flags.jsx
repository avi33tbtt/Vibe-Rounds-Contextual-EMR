const LEVELS = { critical: 'Critical', warning: 'Warning', info: 'Note', unit: 'Unit mismatch' };

export default function Flags({ flags }) {
  return (
    <ul aria-label="Flags">
      {flags.map((f) => (
        <li key={`${f.fieldId}|${f.message}`}><strong>{LEVELS[f.level]}</strong> {f.message}{f.draft && ' (draft rule, not reviewed)'}</li>
      ))}
    </ul>
  );
}
