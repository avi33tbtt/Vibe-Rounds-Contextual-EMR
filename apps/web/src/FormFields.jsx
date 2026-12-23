import Flags from './Flags.jsx';
import { visibleIds, coerce, checkValue, calculate } from '../../../packages/core/src/form-logic.mjs';

function Input({ field, value, result, onChange }) {
  const set = (e) => onChange(e.target.value);
  if (field.calculate) return <output aria-label={field.label}>{result ?? '–'}</output>;
  if (field.type === 'choice' || field.type === 'boolean') {
    const options = field.type === 'choice' ? field.options : [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }];
    return (
      <select aria-label={field.label} value={value ?? ''} onChange={set}>
        <option value="">not recorded</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  if (field.type === 'text') return <textarea aria-label={field.label} value={value ?? ''} onChange={set} maxLength={500} />;
  const type = { decimal: 'number', integer: 'number', date: 'date' }[field.type] || 'text';
  const step = field.type === 'decimal' ? 'any' : undefined;
  return <input aria-label={field.label} type={type} step={step} value={value ?? ''} onChange={set} />;
}

export default function FormFields({ form, answers, units, shared, recent, onAnswer, onUnit }) {
  const shown = visibleIds(form, answers);
  const results = calculate(form, answers, units);
  const last = (field) => field.code && recent[`${field.code.system}|${field.code.code}`];
  return form.sections.map((section) => (
    <fieldset key={section.id}>
      <legend>{section.title}</legend>
      {section.fields.filter((f) => shown.has(f.id) && !shared.has(f.id)).map((field) => (
        <p key={field.id}>
          <span>{field.label} </span>
          <Input field={field} value={answers[field.id]} result={results[field.id]} onChange={(v) => onAnswer(field.id, v)} />
          {field.unit && (field.calculate
            ? <span> {field.unit}</span>
            : <input aria-label={`${field.label} unit`} size={8} value={units[field.id] ?? field.unit} onChange={(e) => onUnit(field.id, e.target.value)} />)}
          {last(field) && <small> Last: {String(last(field).value)} {last(field).unit} on {last(field).date} ({last(field).source})</small>}
          <Flags flags={field.calculate
            ? checkValue(field, results[field.id], field.unit)
            : checkValue(field, coerce(field, answers[field.id]), (units[field.id] ?? field.unit)?.trim())} />
        </p>
      ))}
    </fieldset>
  ));
}
