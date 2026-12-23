import { useState } from 'react';

export default function ResultEntry({ unit: listed, onSave }) {
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState(listed);
  const submit = (e) => { e.preventDefault(); onSave({ value, unit }); };
  return (
    <form onSubmit={submit} className="inline">
      <label>Result <input value={value} maxLength={500} onChange={(e) => setValue(e.target.value)} required /></label>
      <label>Unit <input value={unit} maxLength={50} onChange={(e) => setUnit(e.target.value)} readOnly={Boolean(listed)} /></label>
      <button>Save result</button>
    </form>
  );
}
