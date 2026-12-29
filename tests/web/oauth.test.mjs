/**
 * Sign in with Google: the decisions, without a network or a framework.
 *
 * The module under test is TypeScript with no Next imports, so `node --test` strips the types
 * and runs it directly (same arrangement as csrf.test.mjs).
 *
 * The challenge vector is the one in RFC 7636 appendix B: if the S256 derivation here ever
 * drifts from that, every sign-in fails at the provider with "code challenge does not match",
 * and it would be a mystery on the live site rather than a red test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NEXT,
  OAUTH_COOKIE_PATH,
  attemptCookieOptions,
  authorizeUrl,
  callbackUrl,
  challengeFor,
  createAttempt,
  decodeAttempt,
  encodeAttempt,
  parseSession,
  safeNext,
  tokenRequest,
} from '../../apps/web/lib/oauth.ts';
import { oauthErrorMessage } from '../../apps/web/lib/oauth-errors.ts';

const SUPABASE = 'https://gfcctsfgadsupekbkwfe.supabase.co';
const ORIGIN = 'https://tech-map-by-compumob-production.up.railway.app';

test('the S256 challenge matches the RFC 7636 vector', () => {
  assert.equal(
    challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  );
});

test('a new attempt carries an unguessable flow and verifier', () => {
  const attempt = createAttempt();
  assert.equal(attempt.next, DEFAULT_NEXT);
  // 32 random bytes, base64url: 43 characters, inside PKCE's 43-128.
  assert.equal(attempt.verifier.length, 43);
  assert.match(attempt.verifier, /^[A-Za-z0-9_-]+$/);
  assert.match(attempt.flow, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(attempt.flow, createAttempt().flow);
  assert.notEqual(attempt.verifier, createAttempt().verifier);
});

test('the landing path is a path on this site or the default', () => {
  assert.equal(safeNext('/sites'), '/sites');
  assert.equal(safeNext('/assets/abc?tab=specs'), '/assets/abc?tab=specs');
  // An open redirect would be the easiest thing to get wrong here.
  assert.equal(safeNext('//evil.example'), DEFAULT_NEXT);
  assert.equal(safeNext('https://evil.example'), DEFAULT_NEXT);
  assert.equal(safeNext('/\\evil.example'), DEFAULT_NEXT);
  assert.equal(safeNext(''), DEFAULT_NEXT);
  assert.equal(safeNext(null), DEFAULT_NEXT);
  assert.equal(safeNext(undefined), DEFAULT_NEXT);
});

test('the attempt cookie round-trips and refuses anything malformed', () => {
  const attempt = createAttempt('/sites');
  assert.deepEqual(decodeAttempt(encodeAttempt(attempt)), attempt);

  assert.equal(decodeAttempt(undefined), null);
  assert.equal(decodeAttempt(''), null);
  assert.equal(decodeAttempt('not json'), null);
  assert.equal(decodeAttempt('{}'), null);
  assert.equal(decodeAttempt(JSON.stringify({ flow: 'abc' })), null);
  assert.equal(decodeAttempt(JSON.stringify({ flow: '', verifier: 'v' })), null);
  // A hostile `next` is neutralised on the way out, not trusted because it was stored.
  assert.equal(decodeAttempt(JSON.stringify({ flow: 'f', verifier: 'v', next: '//evil.example' }))?.next, DEFAULT_NEXT);
});

test('the attempt cookie is HttpOnly, scoped to the auth routes and short-lived', () => {
  const options = attemptCookieOptions();
  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, 'lax');
  assert.equal(options.path, OAUTH_COOKIE_PATH);
  assert.ok(options.maxAge > 0 && options.maxAge <= 600);
});

test('the authorize URL is the provider flow with PKCE attached', () => {
  const url = new URL(
    authorizeUrl({
      supabaseUrl: `${SUPABASE}/`,
      redirectTo: callbackUrl(ORIGIN, 'flow-1'),
      challenge: 'challenge-1',
      flow: 'flow-1',
    }),
  );
  assert.equal(`${url.origin}${url.pathname}`, `${SUPABASE}/auth/v1/authorize`);
  assert.equal(url.searchParams.get('provider'), 'google');
  assert.equal(url.searchParams.get('code_challenge'), 'challenge-1');
  assert.equal(url.searchParams.get('code_challenge_method'), 's256');
  assert.equal(url.searchParams.get('state'), 'flow-1');
  // The redirect has to be the callback with its flow id, because that is the only part of the
  // URL this app controls: Supabase appends `code` to it and nothing else.
  assert.equal(url.searchParams.get('redirect_to'), `${ORIGIN}/auth/callback?flow=flow-1`);
});

test('the callback URL keeps the flow id and the origin clean', () => {
  assert.equal(callbackUrl(`${ORIGIN}/`, 'f 1'), `${ORIGIN}/auth/callback?flow=f%201`);
});

test('the token request is the PKCE exchange, with the publishable key as apikey', () => {
  const { url, init } = tokenRequest({
    supabaseUrl: `${SUPABASE}/`,
    publishableKey: 'sb_publishable_test',
    authCode: 'code-1',
    codeVerifier: 'verifier-1',
  });
  assert.equal(url, `${SUPABASE}/auth/v1/token?grant_type=pkce`);
  assert.equal(init.method, 'POST');
  assert.deepEqual(init.headers, { 'content-type': 'application/json', apikey: 'sb_publishable_test' });
  assert.deepEqual(JSON.parse(String(init.body)), { auth_code: 'code-1', code_verifier: 'verifier-1' });
});

test('a token response is only a session when it carries a refresh token', () => {
  const session = parseSession(
    { access_token: 'at', refresh_token: 'rt', expires_in: 3600 },
    1_000,
  );
  assert.deepEqual(session, { accessToken: 'at', refreshToken: 'rt', expiresAt: 4_600 });

  assert.equal(parseSession({ access_token: 'at', expires_in: 3600 }), null);
  assert.equal(parseSession({ refresh_token: 'rt' }), null);
  assert.equal(parseSession(null), null);
  assert.equal(parseSession({ error: 'invalid_grant' }), null);
  assert.equal(parseSession({ access_token: 'at', refresh_token: 'rt', expires_at: 1_234 })?.expiresAt, 1_234);
});

test('a callback error becomes a sentence, and an unknown code still says something', () => {
  assert.equal(oauthErrorMessage('denied'), 'Google sign-in was cancelled.');
  assert.match(String(oauthErrorMessage('state')), /could not be checked/);
  assert.match(String(oauthErrorMessage('something-else')), /did not finish/);
  assert.equal(oauthErrorMessage(null), null);
  assert.equal(oauthErrorMessage(''), null);
});
