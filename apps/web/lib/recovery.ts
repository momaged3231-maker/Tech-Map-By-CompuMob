/**
 * The recovery link Supabase emails carries its session in the URL fragment.
 *
 * A fragment never reaches a server, so the page reads it in the browser and hands
 * the tokens to the BFF exactly once. This module is free of framework imports, the
 * way lib/csrf.ts is, so the parsing can be unit-tested without booting Next:
 * `tests/web/recovery.test.mjs`.
 *
 * The link is also the only place a person can arrive with an expired or already-used
 * token, so "what does this link say" is a real answer and not an afterthought.
 */

export interface RecoverySession {
  accessToken: string;
  refreshToken: string;
}

export type RecoveryLink =
  | { ok: true; session: RecoverySession }
  | { ok: false; message: string };

/** The shortest password we accept when someone is setting a new one. */
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Read `#access_token=…&refresh_token=…&type=recovery`, or the error Supabase puts
 * there when the link is spent.
 */
export function readRecoveryFragment(hash: string): RecoveryLink {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);

  const error = params.get('error_description') ?? params.get('error');
  if (error) {
    return { ok: false, message: 'That reset link has expired or was already used. Request a new one.' };
  }

  const type = params.get('type');
  if (type && type !== 'recovery') {
    return { ok: false, message: 'That link is not a password reset link.' };
  }

  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (!accessToken || !refreshToken) {
    return { ok: false, message: 'Open the link from the reset email to choose a new password.' };
  }

  return { ok: true, session: { accessToken, refreshToken } };
}

/** Null when the password is acceptable, otherwise what to tell the person. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return null;
}
