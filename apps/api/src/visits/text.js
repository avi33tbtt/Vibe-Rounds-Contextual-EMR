// The written fields of a visit or a template.
const { bad } = require('../records/values');

const TEXT = ['complaint', 'history', 'examination', 'plan'];

const readText = (body) => TEXT.map((name) => {
  const value = body?.[name] ?? '';
  if (typeof value !== 'string' || value.length > 5000) throw bad(`The ${name} is text of up to 5000 characters.`);
  return value.trim();
});

module.exports = { TEXT, readText };
