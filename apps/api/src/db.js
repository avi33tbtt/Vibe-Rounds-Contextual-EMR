const { Pool } = require('pg');

function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) return null;
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
  // an idle client losing its connection must not stop the server
  pool.on('error', (err) => console.error('database:', err.message));
  return pool;
}

module.exports = { createPool };
