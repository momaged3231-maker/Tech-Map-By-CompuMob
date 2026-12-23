/**
 * BFF CSRF rules.
 *
 * Regression: requiring an Origin header on every method made
 * GET /auth/mfa/factors impossible from the MFA screen. Browsers do not send
 * Origin on a same-origin GET, so the route answered 403 CSRF_ORIGIN_MISSING
 * and the page could never reach enrolment.
 *
 * The module under test is TypeScript; CI runs Node 24, which strips types, so
 * `node --test tests/web/csrf.test.mjs` needs no build step.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { csrfProblem } from '../../apps/web/lib/csrf.ts';

const HOST = 'techmap.example';
const ORIGIN = `https://${HOST}`;
const BASE = { host: HOST, 'x-techmap-bff': '1' };

function check(method, headers = {}, allowedOrigins = '') {
  const lower = new Map(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
  return csrfProblem({ method, header: (name) => lower.get(name) ?? null, allowedOrigins });
}

test('a same-origin GET with no Origin header is allowed', () => {
  // What a browser actually sends for fetch('/auth/mfa/factors'): no Origin,
  // Sec-Fetch-Site: same-origin, and the custom header the client sets.
  const problem = check('GET', { ...BASE, 'sec-fetch-site': 'same-origin' });
  assert.equal(problem, null);
});

test('a GET with no Origin and no Sec-Fetch-Site header is allowed', () => {
  // Non-browser callers (health probes, scripts) send neither.
  assert.equal(check('GET', BASE), null);
});

test('a HEAD request with no Origin header is allowed', () => {
  assert.equal(check('HEAD', BASE), null);
});

test('a GET still requires the custom BFF header', () => {
  const problem = check('GET', { host: HOST, 'sec-fetch-site': 'same-origin' });
  assert.equal(problem?.code, 'CSRF_HEADER_MISSING');
});

test('a GET from another origin is still refused', () => {
  const problem = check('GET', { ...BASE, origin: 'https://evil.example' });
  assert.equal(problem?.code, 'CSRF_ORIGIN_REJECTED');
});

test('a GET from another origin is refused even when Origin is allowlisted nowhere', () => {
  const problem = check('GET', { ...BASE, origin: 'https://evil.example' }, ORIGIN);
  assert.equal(problem?.code, 'CSRF_ORIGIN_REJECTED');
});

test('a GET marked cross-site is refused', () => {
  const problem = check('GET', { ...BASE, 'sec-fetch-site': 'cross-site' });
  assert.equal(problem?.code, 'CSRF_CROSS_SITE');
});

test('a POST with no Origin header is still refused', () => {
  const problem = check('POST', { ...BASE, 'sec-fetch-site': 'same-origin' });
  assert.equal(problem?.code, 'CSRF_ORIGIN_MISSING');
});

test('a same-origin POST is allowed', () => {
  assert.equal(check('POST', { ...BASE, origin: ORIGIN, 'sec-fetch-site': 'same-origin' }), null);
});

test('a POST from another origin is refused', () => {
  const problem = check('POST', { ...BASE, origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' });
  assert.equal(problem?.code, 'CSRF_ORIGIN_REJECTED');
});

test('a POST from an allowlisted origin is allowed', () => {
  assert.equal(check('POST', { ...BASE, origin: 'https://admin.example' }, 'https://admin.example'), null);
});

test('a POST with a malformed Origin header is refused', () => {
  const problem = check('POST', { ...BASE, origin: 'not a url' });
  assert.equal(problem?.code, 'CSRF_ORIGIN_INVALID');
});
