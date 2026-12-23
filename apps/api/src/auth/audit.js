// Never put passwords, tokens or clinical content in detail.
async function audit(db, user, action, detail = null) {
  await db.query('insert into audit_log (user_id, username, action, detail) values ($1, $2, $3, $4)', [
    user?.id ?? null, user?.username ?? null, action, detail && JSON.stringify(detail)
  ]);
}

module.exports = { audit };
