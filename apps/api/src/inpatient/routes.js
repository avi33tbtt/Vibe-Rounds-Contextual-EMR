const express = require('express');
const { admissionRoutes } = require('./admissions');

function inpatientRoutes(pool, env) {
  const router = express.Router();
  admissionRoutes(router, pool, env);
  return router;
}

module.exports = { inpatientRoutes };
