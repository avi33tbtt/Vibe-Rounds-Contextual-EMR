const express = require('express');
const { admissionRoutes } = require('./admissions');
const { nursingRoutes } = require('./nursing');

function inpatientRoutes(pool, env) {
  const router = express.Router();
  admissionRoutes(router, pool, env);
  nursingRoutes(router, pool, env);
  return router;
}

module.exports = { inpatientRoutes };
