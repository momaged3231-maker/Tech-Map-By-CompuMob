import { createHash, randomBytes } from 'node:crypto';

/**
 * Sign in with Google: the server half of the flow.
 *
 * The app already keeps the whole session on the server (BFF): the browser holds an access
 * token in memory and the refresh token in an HttpOnly cookie. An OAuth sign-in has to end in
 * the same place, so the code exchange happens here, on the server, and the browser only ever
 * sees a redirect. Nothing in this module touches the network or the framework, so
 * `tests/web/oauth.test.mjs` can exercise every decision without booting Next.
 *
 * The flow is PKCE, and the verifier never leaves the server: it is written into a short-lived
 * HttpOnly cookie when the flow starts and read back when Google returns. The `flow` id in the
 * callback URL is the cookie's other half - a callback that arrives without the cookie that
 * started it is refused, which is what stops one person's code from being replayed into
 * another person's browser.
 */

/** Holds the attempt while the person is at Google. Scoped to the BFF auth routes. */
export const OAUTH_COOKIE = 'techmap_oauth';
export const OAUTH_COOKIE_PATH = '/auth';
/** Ten minutes at the consent screen is generous; a stale attempt is a liability. */
export const OAUTH_ATTEMPT_SECONDS = 10 * 60;

export const OAUTH_PROVIDER = 'google';
/** Where a signed-in person lands. The same screen the password form sends them to. */
export const DEFAULT_NEXT = '/customers';

export interface OAuthAttempt {
  /** Matches the `flow` query parameter on the callback URL. */
  flow: string;
  /** PKCE code verifier. Stays server-side. */
  verifier: string;
  /** Same-site path to land on after the exchange. */
  next: string;
}

function base64url(input: Buffer): string {
  return input.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A fresh attempt: two independent random values, both unguessable. */
export function createAttempt(next?: string | null): OAuthAttempt {
  return {
    flow: base64url(randomBytes(16)),
    verifier: base64url(randomBytes(32)),
    next: safeNext(next),
  };
}

/** S256 challenge: base64url(sha256(verifier)), the form Supabase expects. */
export function challengeFor(verifier: string): string {
  return base64url(createHash('sha256').update(verifier).digest());
}

/**
 * Where the callback may send someone afterwards.
 *
 * Only a path on this site. An absolute URL or a protocol-relative one (`//host`) would turn
 * the callback into an open redirect, so anything that is not a plain path falls back to the
 * default screen.
 */
export function safeNext(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_NEXT;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return DEFAULT_NEXT;
  return raw;
}

export function attemptCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    // Lax, not Strict: the callback is a top-level navigation from Google's domain, and a
    // Strict cookie would not be sent with it, so every sign-in would fail its own check.
    sameSite: 'lax' as const,
    path: OAUTH_COOKIE_PATH,
    maxAge: OAUTH_ATTEMPT_SECONDS,
  };
}

export function encodeAttempt(attempt: OAuthAttempt): string {
  return JSON.stringify({ flow: attempt.flow, verifier: attempt.verifier, next: attempt.next });
}

/** Reads the attempt back. Anything malformed is no attempt at all, never a partial one. */
export function decodeAttempt(raw: string | undefined | null): OAuthAttempt | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OAuthAttempt>;
    if (typeof parsed.flow !== 'string' || typeof parsed.verifier !== 'string') return null;
    if (!parsed.flow || !parsed.verifier) return null;
    return {
      flow: parsed.flow,
      verifier: parsed.verifier,
      next: safeNext(typeof parsed.next === 'string' ? parsed.next : null),
    };
  } catch {
    return null;
  }
}

/** The URL Supabase sends the browser to when someone clicks "Continue with Google". */
export function authorizeUrl(params: {
  supabaseUrl: string;
  redirectTo: string;
  challenge: string;
  flow: string;
  provider?: string;
}): string {
  const base = params.supabaseUrl.replace(/\/+$/, '');
  const query = new URLSearchParams({
    provider: params.provider ?? OAUTH_PROVIDER,
    redirect_to: params.redirectTo,
    code_challenge: params.challenge,
    code_challenge_method: 's256',
    state: params.flow,
  });
  return `${base}/auth/v1/authorize?${query.toString()}`;
}

/**
 * The callback URL for one attempt. The flow id rides in the query string because Supabase
 * appends its own `code` parameter to whatever `redirect_to` it is given.
 */
export function callbackUrl(origin: string, flow: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/auth/callback?flow=${encodeURIComponent(flow)}`;
}

/**
 * The request that trades the authorization code for a session.
 *
 * This is the same call `supabase.auth.exchangeCodeForSession()` makes; it is built here
 * instead of through the SDK because the SDK keeps the verifier in its own storage, and this
 * app's only storage for it is an HttpOnly cookie.
 */
export function tokenRequest(params: {
  supabaseUrl: string;
  publishableKey: string;
  authCode: string;
  codeVerifier: string;
}): { url: string; init: RequestInit } {
  const base = params.supabaseUrl.replace(/\/+$/, '');
  return {
    url: `${base}/auth/v1/token?grant_type=pkce`,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: params.publishableKey },
      body: JSON.stringify({ auth_code: params.authCode, code_verifier: params.codeVerifier }),
      cache: 'no-store',
    },
  };
}

export interface ExchangedSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

/** Reads the token endpoint's answer. A session without a refresh token is not a session. */
export function parseSession(payload: unknown, nowSeconds = Math.floor(Date.now() / 1000)): ExchangedSession | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as { access_token?: unknown; refresh_token?: unknown; expires_at?: unknown; expires_in?: unknown };
  if (typeof body.access_token !== 'string' || !body.access_token) return null;
  if (typeof body.refresh_token !== 'string' || !body.refresh_token) return null;
  const expiresAt =
    typeof body.expires_at === 'number'
      ? body.expires_at
      : typeof body.expires_in === 'number'
        ? nowSeconds + body.expires_in
        : nowSeconds;
  return { accessToken: body.access_token, refreshToken: body.refresh_token, expiresAt };
}
