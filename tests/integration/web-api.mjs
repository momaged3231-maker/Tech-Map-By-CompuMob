/**
 * Integration proof: web server-side fetch logic target (API) reachable standalone,
 * plus built web homepage renders API status when API is up.
 * Prerequisites: api + web built (npm run build). Spawns both, asserts, cleans up.
 */
import { spawn } from 'node:child_process';

const API_PORT = process.env.TEST_API_PORT ?? '3101';
const WEB_PORT = process.env.TEST_WEB_PORT ?? '3100';
const apiBase = `http://127.0.0.1:${API_PORT}`;
const webBase = `http://127.0.0.1:${WEB_PORT}`;

function spawnProc(cmd, args, env, label, cwd) {
  const proc = spawn(cmd === 'node' ? process.execPath : cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });
  proc.stdout.on('data', (d) => process.stdout.write(`[${label}] ${d}`));
  proc.stderr.on('data', (d) => process.stderr.write(`[${label}:err] ${d}`));
  return proc;
}

async function waitFor(url, label, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
const nextBin = resolve(
  existsSync('node_modules/next/dist/bin/next')
    ? 'node_modules/next/dist/bin/next'
    : 'apps/web/node_modules/next/dist/bin/next',
);
const api = spawnProc('node', ['apps/api/dist/main.js'], { API_PORT, NODE_ENV: 'test', CORS_ORIGINS: webBase }, 'api');
const web = spawnProc('node', [nextBin, 'start', '-p', WEB_PORT], { API_BASE_URL: apiBase }, 'web', resolve('apps/web'));

try {
  await waitFor(`${apiBase}/api/v1/health`, 'api health');
  const healthRes = await fetch(`${apiBase}/api/v1/health`);
  const health = await healthRes.json();
  if (health?.data?.status !== 'ok' || health?.data?.service !== 'techmap-api') {
    throw new Error(`Unexpected health payload: ${JSON.stringify(health)}`);
  }
  console.log('PASS api health:', JSON.stringify(health.data));

  const docsRes = await fetch(`${apiBase}/api/docs-json`);
  if (!docsRes.ok) throw new Error(`OpenAPI docs-json failed: ${docsRes.status}`);
  const spec = await docsRes.json();
  if (!spec?.info?.title?.includes('TechMap')) throw new Error('OpenAPI title missing');
  console.log('PASS openapi:', spec.info.title, spec.info.version);

  // The web server reaches the API from the server side. This used to be asserted through a
  // line of API status printed on the front page; the front page is now the product's front
  // door, so the same proof lives on the deployment's own status route.
  await waitFor(`${webBase}/api/status`, 'web status route');
  const statusRes = await fetch(`${webBase}/api/status`);
  const status = await statusRes.json();
  if (status?.api?.status !== 'ok' || status?.api?.service !== 'techmap-api') {
    throw new Error(`Web status route did not report the API: ${JSON.stringify(status)}`);
  }
  console.log('PASS web server-side fetch of api health (web -> api communication proven)');

  // A visitor with no session is not bounced into the app blind: the root sends them to the
  // sign-in page, and that page says what they are signing in to.
  const root = await fetch(`${webBase}/`, { redirect: 'manual' });
  const location = root.headers.get('location') ?? '';
  if (root.status < 300 || root.status >= 400 || !location.includes('/signin')) {
    throw new Error(`Signed-out root should redirect to /signin, got ${root.status} ${location}`);
  }
  const signinHtml = await (await fetch(`${webBase}/signin`)).text();
  if (!signinHtml.includes('Sign in to TechMap')) {
    throw new Error('The sign-in page did not render');
  }
  console.log('PASS signed-out root redirects to /signin');

  // API standalone proof: kill web, API must still answer.
  web.kill();
  await new Promise((r) => setTimeout(r, 1000));
  const again = await fetch(`${apiBase}/api/v1/health`);
  if (!again.ok) throw new Error('API failed with web unavailable');
  console.log('PASS api runs independently with web unavailable');
  console.log('INTEGRATION: ALL PASS');
} finally {
  api.kill();
  web.kill();
}
