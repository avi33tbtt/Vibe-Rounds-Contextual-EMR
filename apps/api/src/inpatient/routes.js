const express = require('express');
const { admissionRoutes } = require('./admissions');
const { nursingRoutes } = require('./nursing');
const { medicineRoutes } = require('./medicines');
const { dischargeRoutes } = require('./discharge');

function inpatientRoutes(pool, env) {
  const router = express.Router();
  admissionRoutes(router, pool, env);
  nursingRoutes(router, pool, env);
  medicineRoutes(router, pool);
  dischargeRoutes(router, pool, env);
  return router;
}

module.exports = { inpatientRoutes };
