import { NextResponse, type NextRequest } from 'next/server';

/** D-02: 8 hour session lifetime. The refresh cookie carries it. */
export const SESSION_SECONDS = 8 * 60 * 60;
export const REFRESH_COOKIE = 'techmap_refresh';
export const BFF_HEADER = 'x-techmap-bff';

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/auth',
    maxAge: SESSION_SECONDS,
  };
}

export function jsonError(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * Cookie-authenticated BFF endpoints are the CSRF surface, so every mutating
 * request must prove it came from this origin: same host as the request, an
 * explicit allowlist entry, and the custom header a cross-site form cannot set.
 */
export function checkOrigin(request: NextRequest): NextResponse | null {
  if (request.headers.get(BFF_HEADER) !== '1') {
    return jsonError(403, 'CSRF_HEADER_MISSING', 'Missing required request header');
  }

  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin') {
    return jsonError(403, 'CSRF_CROSS_SITE', 'Cross-site request rejected');
  }

  const origin = request.headers.get('origin');
  if (!origin) return jsonError(403, 'CSRF_ORIGIN_MISSING', 'Missing Origin header');

  const allowed = (process.env.BFF_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  const host = request.headers.get('host');
  let originHost = '';
  try {
    originHost = new URL(origin).host;
  } catch {
    return jsonError(403, 'CSRF_ORIGIN_INVALID', 'Invalid Origin header');
  }

  if (originHost !== host && !allowed.includes(origin)) {
    return jsonError(403, 'CSRF_ORIGIN_REJECTED', 'Origin not allowed');
  }

  return null;
}

export async function readJson<T>(request: NextRequest): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export function authFailure(status: number | undefined, message: string) {
  const code = status === 400 || status === 422 ? 'INVALID_CREDENTIALS' : 'AUTH_FAILED';
  return jsonError(401, code, message);
}
