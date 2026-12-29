/**
 * What the sign-in screen says when a Google round trip did not finish.
 *
 * Kept in its own module, with no imports, because the screen that shows these is a client
 * component and the rest of the OAuth code is server-only (it signs challenges with node:crypto).
 * A browser bundle must never pull that in.
 */
export const OAUTH_ERRORS = {
  state: 'That Google sign-in could not be checked. Try again.',
  denied: 'Google sign-in was cancelled.',
  exchange: 'Google signed you in, but the app could not open a session. Try again.',
  config: 'Google sign-in is not configured on this server yet.',
} as const;

export type OAuthErrorCode = keyof typeof OAUTH_ERRORS;

export function oauthErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  return (OAUTH_ERRORS as Record<string, string>)[code] ?? 'Google sign-in did not finish. Try again.';
}
