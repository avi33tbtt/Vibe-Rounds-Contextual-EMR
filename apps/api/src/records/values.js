// Input checks shared by the record routes.
const bad = (message, status = 400) => Object.assign(new Error(message), { status });

function text(value, label, { max = 200, required = false } = {}) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (required && !v) throw bad(`${label} is required.`);
  if (v.length > max) throw bad(`${label} is too long.`);
  return v || null;
}

// a real calendar date, not in the future unless allowed
function date(value, label, { future = false } = {}) {
  if (value === undefined || value === null || value === '') return null;
  const ok = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
  if (!ok || value < '1900-01-01') throw bad(`${label} is not a valid date.`);
  // one day of slack for time zones ahead of UTC
  if (!future && Date.parse(value) > Date.now() + 86400000) throw bad(`${label} is in the future.`);
  return value;
}

// a date, or a date and time with a zone; stored as UTC
function moment(value, label) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw bad(`${label} is not a valid time.`);
  if (value.length === 10) return date(value, label);
  const full = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!full || Number.isNaN(Date.parse(value))) throw bad(`${label} is not a valid time.`);
  date(full[1], label);
  if (Date.parse(value) > Date.now() + 300000) throw bad(`${label} is in the future.`);
  return new Date(value).toISOString();
}

module.exports = { bad, text, date, moment };
