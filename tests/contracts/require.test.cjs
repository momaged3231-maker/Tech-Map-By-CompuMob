/**
 * Proves the shared packages resolve from CommonJS, which is how the NestJS API
 * loads them at runtime. Fails on an ESM-only build (ERR_REQUIRE_ESM).
 * Requires the packages to be built first: npm run build:packages.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('require(@techmap/contracts) works from CommonJS', () => {
  const contracts = require('@techmap/contracts');
  assert.equal(contracts.API_BASE_PATH, '/api/v1');
  assert.equal(typeof contracts.API_BASE_PATH, 'string');
});
