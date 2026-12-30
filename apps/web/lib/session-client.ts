'use client';

/**
 * Browser session. The access token lives in this module's memory only: a reload
 * loses it and the BFF mints a new one from the HttpOnly refresh cookie. Nothing
 * here writes to localStorage, sessionStorage or IndexedDB.
 */

/** Thrown when the deployed build has no API origin configured. */
export class ApiConfigError extends Error {}

/** Thrown when the API or the BFF cannot be reached, or does not answer in time. */
export class ApiNetworkError extends Error {}

const REQUEST_TIMEOUT_MS = 15_000;

let accessToken: string | null = null;

/**
 * The refresh in flight, if there is one.
 *
 * Two screens' worth of fetches can start before the first token exists (the assets screen
 * asks for customers and sites at the same time), and each refresh rotates the refresh
 * cookie. Without this, the second caller would present a cookie the first had already
 * rotated: one of them fails, or the pair rotates twice for one page load. Callers that
 * arrive while a refresh is running wait on the same promise.
 */
let refreshInFlight: Promise<string | null> | null = null;

/**
 * The API origin for browser calls. There is no silent fallback in a production
 * build: a missing NEXT_PUBLIC_API_BASE_URL raises a configuration error instead of
 * calling localhost from a deployed page.
 */
export function resolveApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (process.env.NODE_ENV !== 'production') return 'http://localhost:3001';
  throw new ApiConfigError(
    'NEXT_PUBLIC_API_BASE_URL is not set for this build, so the browser cannot reach the API.',
  );
}

async function withTimeout(input: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof ApiConfigError) throw error;
    const reason = error instanceof Error && error.name === 'AbortError' ? 'timed out' : 'could not be reached';
    throw new ApiNetworkError(`Request to ${input} ${reason}.`);
  } finally {
    clearTimeout(timer);
  }
}

function bffHeaders(): HeadersInit {
  return { 'content-type': 'application/json', 'x-techmap-bff': '1' };
}

/** Same-origin BFF call, with the custom header the CSRF guard requires. */
export function bffFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return withTimeout(path, { ...init, headers: { ...bffHeaders(), ...(init.headers ?? {}) } });
}

export async function signIn(email: string, password: string): Promise<void> {
  const response = await bffFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const body = (await response.json().catch(() => ({}))) as { accessToken?: string; error?: { message?: string } };
  if (!response.ok || !body.accessToken) {
    throw new Error(body.error?.message ?? 'Sign-in failed');
  }
  accessToken = body.accessToken;
}

/**
 * Creating an account with an email address and a password.
 *
 * The identity provider decides the last step: when the project requires a confirmed
 * email there is no session yet, and the answer says so rather than pretending the
 * person is signed in. A session that does come back is installed here, so the caller
 * only has to decide where to send them.
 */
export interface SignUpResult {
  status: 'signed_in' | 'confirmation_required';
  userId: string | null;
}

export async function signUp(email: string, password: string): Promise<SignUpResult> {
  const response = await bffFetch('/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const body = (await response.json().catch(() => ({}))) as {
    status?: string;
    accessToken?: string;
    userId?: string | null;
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    const message = body.error?.message ?? '';
    if (/already registered|already exists|user already/i.test(message)) {
      throw new Error('That email already has an account. Sign in instead.');
    }
    throw new Error(message || 'That account could not be created.');
  }

  if (body.status === 'signed_in' && body.accessToken) {
    accessToken = body.accessToken;
    return { status: 'signed_in', userId: body.userId ?? null };
  }
  return { status: 'confirmation_required', userId: body.userId ?? null };
}

/**
 * Re-authentication for a reveal, in two steps when the account needs them.
 *
 * The API refuses a reveal unless the token proves the person proved who they are in the last
 * five minutes, and a refreshed token keeps the old proof time. So the card asks for the
 * password and sends the token it gets back as `x-techmap-step-up`. The password goes to the
 * BFF, never to the API, and is not kept here.
 *
 * Two things this deliberately does not do: it does not install the returned token as the
 * page's token, and it does not fall back to a password-only token for an account with
 * two-factor. Both used to happen, and one refused reveal left the whole page signed in at
 * the wrong assurance level.
 */
export interface StepUpStart {
  token: string | null;
  needsMfa: boolean;
}

export async function startStepUp(email: string, password: string): Promise<StepUpStart> {
  const response = await bffFetch('/auth/step-up', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const body = (await response.json().catch(() => ({}))) as {
    accessToken?: string;
    needsMfa?: boolean;
    error?: { message?: string };
  };
  if (!response.ok) throw new Error(body.error?.message ?? 'That password was not accepted');
  if (body.needsMfa) return { token: null, needsMfa: true };
  if (!body.accessToken) throw new Error('That password was not accepted');
  return { token: body.accessToken, needsMfa: false };
}

/** The code step: returns the aal2 token the reveal needs. */
export async function completeStepUp(code: string): Promise<string> {
  const response = await bffFetch('/auth/step-up/verify', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
  const body = (await response.json().catch(() => ({}))) as { accessToken?: string; error?: { message?: string } };
  if (!response.ok || !body.accessToken) {
    throw new Error(body.error?.message ?? 'That code was not accepted.');
  }
  return body.accessToken;
}

/**
 * Installs a token the BFF handed back. The MFA verify response carries an aal2 token; without
 * this the module keeps the aal1 token from sign-in, every later call is refused with
 * MFA_REQUIRED, and the step-up screen looks like it did nothing.
 */
export function setAccessToken(token: string): void {
  accessToken = token;
  refreshInFlight = null;
}

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await bffFetch('/auth/token', { method: 'POST' });
      if (!response.ok) {
        accessToken = null;
        return null;
      }
      const body = (await response.json().catch(() => ({}))) as { accessToken?: string };
      accessToken = body.accessToken ?? null;
      return accessToken;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

/**
 * Changes the signed-in person's password. The password goes to the BFF, which applies
 * the rule and asks the identity provider; the API never sees it. The API is told
 * afterwards, through /me/password-policy, that the change happened.
 */
export async function changePassword(password: string): Promise<void> {
  const response = await bffFetch('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!response.ok) {
    throw new Error(body.error?.message ?? 'That password was not accepted.');
  }
}

/**
 * Starts "Sign in with Google" and leaves the page for Google's consent screen.
 *
 * The BFF hands back the URL to visit; the PKCE verifier stays in an HttpOnly cookie, so
 * nothing about the flow is readable from this side. The call never returns a session - the
 * person comes back through /auth/callback, which sets the same refresh cookie a password
 * sign-in sets. A refusal here is a configuration problem on the server, not a bad password.
 */
export async function startGoogleSignIn(): Promise<void> {
  const response = await bffFetch('/auth/oauth/google', { method: 'POST' });
  const body = (await response.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
  if (!response.ok || !body.url) {
    throw new Error(body.error?.message ?? 'Google sign-in could not start.');
  }
  window.location.assign(body.url);
}

export async function signOut(): Promise<void> {
  accessToken = null;
  refreshInFlight = null;
  await bffFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
}

/** Calls the API with the in-memory token, refreshing once on a 401. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const base = resolveApiBaseUrl();
  if (!accessToken) await refreshAccessToken();

  // A FormData body must keep the browser's own multipart content type, with its
  // boundary; anything else is JSON.
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;

  const call = (token: string | null) =>
    withTimeout(`${base}${path}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        ...(isFormData ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });

  let response = await call(accessToken);
  if (response.status === 401) {
    const refreshed = await refreshAccessToken();
    if (refreshed) response = await call(refreshed);
  }
  return response;
}
