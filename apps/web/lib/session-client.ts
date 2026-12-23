'use client';

/**
 * Browser session. The access token lives in this module's memory only: a reload
 * loses it and the BFF mints a new one from the HttpOnly refresh cookie. Nothing
 * here writes to localStorage, sessionStorage or IndexedDB.
 */
let accessToken: string | null = null;

export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001').replace(/\/$/, '');
}

function bffHeaders(): HeadersInit {
  return { 'content-type': 'application/json', 'x-techmap-bff': '1' };
}

export async function signIn(email: string, password: string): Promise<void> {
  const response = await fetch('/auth/login', {
    method: 'POST',
    headers: bffHeaders(),
    body: JSON.stringify({ email, password }),
  });
  const body = (await response.json().catch(() => ({}))) as { accessToken?: string; error?: { message?: string } };
  if (!response.ok || !body.accessToken) {
    throw new Error(body.error?.message ?? 'Sign-in failed');
  }
  accessToken = body.accessToken;
}

export async function refreshAccessToken(): Promise<string | null> {
  const response = await fetch('/auth/token', { method: 'POST', headers: bffHeaders() });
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
  await fetch('/auth/logout', { method: 'POST', headers: bffHeaders() }).catch(() => undefined);
}

/** Calls the API with the in-memory token, refreshing once on a 401. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!accessToken) await refreshAccessToken();
  const call = (token: string | null) =>
    fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        'content-type': 'application/json',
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
