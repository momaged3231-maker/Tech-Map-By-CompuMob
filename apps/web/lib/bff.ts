import { NextResponse, type NextRequest } from 'next/server';
import { BFF_HEADER, csrfProblem } from './csrf';

/** D-02: 8 hour session lifetime. The refresh cookie carries it. */
export const SESSION_SECONDS = 8 * 60 * 60;
export const REFRESH_COOKIE = 'techmap_refresh';

/**
 * The half-finished step-up: a password was accepted, a code has not been.
 *
 * It is a cookie of its own, scoped to the step-up routes and short-lived, so that asking
 * somebody for a password cannot touch their session. Before this, a step-up that stopped at
 * the code step replaced the session token with the password-only one, and every screen
 * behind it started refusing work.
 */
export const STEPUP_COOKIE = 'techmap_stepup';

export function stepUpCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/auth/step-up',
    maxAge: 10 * 60,
  };
}

export { BFF_HEADER };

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
 * Cookie-authenticated BFF endpoints are the CSRF surface, so every request
 * must prove it came from this origin. The rules live in ./csrf: state-changing
 * methods require an Origin, while safe methods carry only the custom header,
 * because browsers omit Origin on a same-origin GET.
 */
export function checkOrigin(request: NextRequest): NextResponse | null {
  const problem = csrfProblem({
    method: request.method,
    header: (name) => request.headers.get(name),
    allowedOrigins: process.env.BFF_ALLOWED_ORIGINS ?? '',
  });
  return problem ? jsonError(403, problem.code, problem.message) : null;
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
