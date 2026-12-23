const express = require('express');
const { admissionRoutes } = require('./admissions');
const { nursingRoutes } = require('./nursing');
const { medicineRoutes } = require('./medicines');

function inpatientRoutes(pool, env) {
  const router = express.Router();
  admissionRoutes(router, pool, env);
  nursingRoutes(router, pool, env);
  medicineRoutes(router, pool);
  return router;
}

module.exports = { inpatientRoutes };
