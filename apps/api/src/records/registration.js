// What the front desk must give to register someone. An age is accepted when the birth date is not known.
const { bad, text, date } = require('./values');

const GENDERS = ['female', 'male', 'other', 'unknown'];

function registration(body) {
  const name = text(body.name, 'Name', { required: true });
  if (!body.gender) throw bad('Gender is required.');
  if (!GENDERS.includes(body.gender)) throw bad(`Gender is one of: ${GENDERS.join(', ')}.`);
  let birthDate = date(body.birthDate, 'Birth date');
  const estimated = !birthDate;
  if (estimated) {
    const age = body.age === undefined || body.age === null || body.age === '' ? NaN : Number(body.age);
    if (!Number.isInteger(age) || age < 0 || age > 125) throw bad('Give a birth date, or an age from 0 to 125.');
    birthDate = `${new Date().getUTCFullYear() - age}-01-01`;
  }
  return {
    name, gender: body.gender, birthDate, estimated,
    phone: text(body.phone, 'Phone', { max: 30 }), address: text(body.address, 'Address', { max: 300 })
  };
}

module.exports = { registration, GENDERS };
