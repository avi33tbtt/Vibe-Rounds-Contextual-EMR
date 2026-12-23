const { orderSetup, HBA1C } = require('./order-setup');

async function billSetup(t) {
  const app = await orderSetup(t);
  const admin = await app.signIn('admin');
  const desk = await app.signIn('frontdesk');
  await admin('/billing/prices', { name: 'HbA1c', price: '450.50', ...HBA1C });
  const bill = async () => {
    await app.order();
    await desk(`/billing/patients/${app.patient}/charges`, {});
    return (await desk(`/billing/patients/${app.patient}/invoices`, {})).body.id;
  };
  return { ...app, admin, desk, bill };
}

module.exports = { billSetup };
