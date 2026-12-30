import { NextResponse, type NextRequest } from 'next/server';
import { authFailure, checkOrigin, jsonError, readJson, REFRESH_COOKIE, refreshCookieOptions } from '../../../lib/bff';
import { supabaseServer } from '../../../lib/supabase-server';
import { PASSWORD_POLICY_VERSION } from '@techmap/contracts';
import { passwordProblem } from '../../../lib/password-policy';

/**
 * Records that this account's password satisfies the product's rule.
 *
 * The app checks the same rule on the sign-up form and on the change screen, and records the
 * version when it has a session to do it with. An email sign-up does not: with "confirm email"
 * on, the sign-up ends without a session, so the record was never written and the person met
 * "Choose a new password" at their first sign-in, right after choosing one.
 *
 * A password the app has just checked against its own rule is exactly what that record means,
 * so it is written here, best effort: a failure to record must never fail the sign-in.
 */
async function recordCheckedPassword(accessToken: string): Promise<void> {
  const base = (process.env.API_BASE_URL ?? '').replace(/\/+$/, '');
  if (!base) return;
  await fetch(`${base}/api/v1/me/password-policy`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ version: PASSWORD_POLICY_VERSION }),
    cache: 'no-store',
  }).catch(() => undefined);
}

interface LoginBody {
  email?: string;
  password?: string;
}

/** Exchanges email and password for an access token (memory) and a refresh cookie. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const body = await readJson<LoginBody>(request);
  if (!body?.email || !body.password) {
    return jsonError(400, 'VALIDATION_ERROR', 'email and password are required');
  }

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const { data, error } = await supabase.auth.signInWithPassword({
    email: body.email,
    password: body.password,
  });
  if (error || !data.session) return authFailure(error?.status, error?.message ?? 'Sign-in failed');

  // Only a password that passes the product's own rule counts as one the app has checked.
  if (passwordProblem(body.password, body.email) === null) {
    await recordCheckedPassword(data.session.access_token);
  }

  const response = NextResponse.json({
    accessToken: data.session.access_token,
    expiresAt: data.session.expires_at,
    userId: data.user?.id,
  });
  response.cookies.set(REFRESH_COOKIE, data.session.refresh_token, refreshCookieOptions());
  return response;
}
