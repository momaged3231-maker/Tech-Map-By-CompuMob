import { NextResponse, type NextRequest } from 'next/server';
import {
  authFailure,
  checkOrigin,
  jsonError,
  readJson,
  STEPUP_COOKIE,
  stepUpCookieOptions,
} from '../../../lib/bff';
import { supabaseServer } from '../../../lib/supabase-server';

interface StepUpBody {
  email?: string;
  password?: string;
}

/**
 * Re-authentication for a reveal, without touching the session.
 *
 * This route exists because the reveal needs a token that proves the person typed their
 * password in the last five minutes, and asking for that password must not disturb the
 * session they are already working in. So the password-only session this creates is kept in
 * a short-lived cookie scoped to this path, and the browser's real session is left alone.
 *
 * If the account has two-factor, the answer says so and names the factor: a password alone
 * cannot reach the assurance level the API requires, and the old code handed that
 * half-authenticated token to the page, which is what left a refused reveal with every other
 * request refusing too.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const body = await readJson<StepUpBody>(request);
  if (!body?.email || !body.password) {
    return jsonError(400, 'VALIDATION_ERROR', 'email and password are required');
  }

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const { data, error } = await supabase.auth.signInWithPassword({
    email: body.email,
    password: body.password,
  });
  if (error || !data.session) return authFailure(error?.status, error?.message ?? 'That password was not accepted');

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = (factors?.all ?? []).find(
    (factor) => factor.factor_type === 'totp' && factor.status === 'verified',
  );

  if (!totp) {
    // No second factor on this account: the password is the whole proof.
    return NextResponse.json({ accessToken: data.session.access_token, needsMfa: false });
  }

  const response = NextResponse.json({ needsMfa: true, factorId: totp.id });
  response.cookies.set(STEPUP_COOKIE, data.session.refresh_token, stepUpCookieOptions());
  return response;
}
