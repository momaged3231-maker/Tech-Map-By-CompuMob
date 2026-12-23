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

export async function refreshAccessToken(): Promise<string | null> {
  const response = await bffFetch('/auth/token', { method: 'POST' });
  if (!response.ok) {
    accessToken = null;
    return null;
  }
  const body = (await response.json().catch(() => ({}))) as { accessToken?: string };
  accessToken = body.accessToken ?? null;
  return accessToken;
}

export async function signOut(): Promise<void> {
  accessToken = null;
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
