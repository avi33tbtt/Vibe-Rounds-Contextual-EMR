// The one place an order changes state, so that every change is logged.
const { bad } = require('../records/values');
const { audit } = require('../auth/audit');

const number = (v) => (/^\d{1,9}$/.test(v) ? Number(v) : 0);

async function logState(db, user, orderId, status, detail = null) {
  await db.query('insert into order_event (order_id, status, detail, user_id) values ($1, $2, $3, $4)', [orderId, status, detail, user.id]);
  await audit(db, user, `order.${status}`, { id: orderId });
}

// call inside a transaction; the row stays locked until it ends
async function lockOrder(db, id, category) {
  const { rows } = await db.query('select * from clinical_order where id = $1 for update', [number(id)]);
  if (!rows.length || (category && rows[0].category !== category)) throw bad('No such order.', 404);
  return rows[0];
}

async function moveOrder(db, user, order, from, to, detail) {
  if (!from.includes(order.status)) throw bad(`This order is ${order.status}. Reload the list.`, 409);
  await db.query('update clinical_order set status = $2 where id = $1', [order.id, to]);
  await logState(db, user, order.id, to, detail);
}

module.exports = { number, logState, lockOrder, moveOrder };
