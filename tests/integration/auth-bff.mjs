/**
 * Live authentication check against a real Supabase project. Opt-in: it needs
 * SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEST_VERIFIED_EMAIL and
 * TEST_VERIFIED_PASSWORD, and prints SKIP (exit 0) when they are absent, so CI
 * without secrets stays green.
 *
 * Proves, against the running web app:
 *   - a real login returns an access token and an HttpOnly refresh cookie
 *   - a wrong password is rejected with 401 and no cookie
 *   - the CSRF guard rejects a request without the BFF header
 *   - the refresh endpoint rotates the cookie and returns a new access token
 *   - logout clears the cookie
 *
 * Never prints tokens. Requires `npm run build:web` first.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const required = ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'TEST_VERIFIED_EMAIL', 'TEST_VERIFIED_PASSWORD'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.log(`SKIP auth-bff: missing ${missing.join(', ')}`);
  process.exit(0);
}

const WEB_PORT = process.env.TEST_WEB_PORT ?? '3200';
const base = `http://127.0.0.1:${WEB_PORT}`;
const headers = { 'content-type': 'application/json', origin: base, 'x-techmap-bff': '1' };

const nextBin = resolve(
  existsSync('node_modules/next/dist/bin/next')
    ? 'node_modules/next/dist/bin/next'
    : 'apps/web/node_modules/next/dist/bin/next',
);
const web = spawn(process.execPath, [nextBin, 'start', '-p', WEB_PORT], {
  cwd: resolve('apps/web'),
  env: { ...process.env },
  stdio: ['ignore', 'pipe', 'pipe'],
});
web.stderr.on('data', (chunk) => process.stderr.write(`[web:err] ${chunk}`));

async function waitFor(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const pass = (label) => console.log(`PASS ${label}`);
const fail = (label, detail) => {
  console.error(`FAIL ${label}: ${detail}`);
  process.exitCode = 1;
};

try {
  await waitFor(`${base}/`);

  // 1. rejected login
  const bad = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email: process.env.TEST_VERIFIED_EMAIL, password: 'definitely-wrong' }),
  });
  const badBody = await bad.json().catch(() => ({}));
  if (bad.status === 401 && badBody?.error?.code === 'INVALID_CREDENTIALS' && !bad.headers.get('set-cookie')) {
    pass('wrong password rejected with 401 and no cookie');
  } else {
    fail('wrong password rejected', `status ${bad.status} code ${badBody?.error?.code}`);
  }

  // 2. CSRF guard
  const noHeader = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ email: process.env.TEST_VERIFIED_EMAIL, password: 'x' }),
  });
  if (noHeader.status === 403) pass('request without the BFF header rejected');
  else fail('CSRF header guard', `status ${noHeader.status}`);

  // 3. real login
  const ok = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: process.env.TEST_VERIFIED_EMAIL,
      password: process.env.TEST_VERIFIED_PASSWORD,
    }),
  });
  const okBody = await ok.json().catch(() => ({}));
  const setCookie = ok.headers.get('set-cookie') ?? '';
  if (ok.status === 200 && typeof okBody.accessToken === 'string') pass('login returns an access token');
  else fail('login', `status ${ok.status} body ${JSON.stringify(Object.keys(okBody))}`);

  if (/techmap_refresh=/.test(setCookie) && /HttpOnly/i.test(setCookie) && /Path=\/auth/i.test(setCookie)) {
    pass('refresh cookie is HttpOnly and scoped to /auth');
  } else {
    fail('refresh cookie attributes', setCookie.replace(/techmap_refresh=[^;]+/, 'techmap_refresh=<redacted>'));
  }

  if (!/access_token/i.test(setCookie) && !/accessToken/i.test(decodeURIComponent(setCookie))) {
    pass('no access token in the cookie');
  } else {
    fail('no access token in the cookie', 'cookie appears to contain an access token');
  }

  const cookie = setCookie.split(';')[0];
  if (!cookie) throw new Error('no cookie captured');

  // 4. refresh rotation
  const refreshed = await fetch(`${base}/auth/token`, { method: 'POST', headers: { ...headers, cookie } });
  const refreshedBody = await refreshed.json().catch(() => ({}));
  const rotated = refreshed.headers.get('set-cookie') ?? '';
  if (refreshed.status === 200 && typeof refreshedBody.accessToken === 'string' && rotated && rotated !== setCookie) {
    pass('refresh returns a new access token and rotates the cookie');
  } else {
    fail('refresh rotation', `status ${refreshed.status}`);
  }

  // 5. logout
  const out = await fetch(`${base}/auth/logout`, { method: 'POST', headers: { ...headers, cookie } });
  const cleared = out.headers.get('set-cookie') ?? '';
  if (out.status === 204 && /techmap_refresh=;|Max-Age=0/i.test(cleared)) pass('logout clears the cookie');
  else fail('logout', `status ${out.status}`);
} catch (error) {
  console.error(`ERROR ${error.message}`);
  process.exitCode = 1;
} finally {
  web.kill();
}
