import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError, readJson, STEPUP_COOKIE, stepUpCookieOptions } from '../../../../lib/bff';
import { supabaseServer } from '../../../../lib/supabase-server';

interface VerifyBody {
  code?: string;
}

/**
 * The code step of a step-up: finishes the challenge started by the password and returns the
 * aal2 token the reveal needs.
 *
 * The session in the browser is never touched. The half-finished one lives in its own cookie,
 * and it is cleared whether the code is accepted or not: a wrong code means starting again,
 * not a page that half-believes it is signed in.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const body = await readJson<VerifyBody>(request);
  const code = body?.code?.trim();
  if (!code) return jsonError(400, 'VALIDATION_ERROR', 'code is required');

  const refreshToken = request.cookies.get(STEPUP_COOKIE)?.value;
  if (!refreshToken) return jsonError(401, 'STEPUP_EXPIRED', 'That took too long. Enter your password again.');

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession({
    refresh_token: refreshToken,
  });
  if (refreshError || !refreshed.session) {
    return jsonError(401, 'STEPUP_EXPIRED', 'That took too long. Enter your password again.');
  }

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = (factors?.all ?? []).find(
    (factor) => factor.factor_type === 'totp' && factor.status === 'verified',
  );
  if (!totp) return jsonError(400, 'MFA_NOT_ENROLLED', 'This account has no authenticator to check against');

  const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: totp.id });
  if (challengeError || !challenge) {
    return jsonError(400, 'MFA_CHALLENGE_FAILED', challengeError?.message ?? 'Could not start the check');
  }

  const { data, error } = await supabase.auth.mfa.verify({
    factorId: totp.id,
    challengeId: challenge.id,
    code,
  });
  if (error || !data) {
    const response = jsonError(400, 'CODE_REJECTED', 'That code was not accepted. Try the next one.');
    response.cookies.set(STEPUP_COOKIE, '', { ...stepUpCookieOptions(), maxAge: 0 });
    return response;
  }

  const response = NextResponse.json({ accessToken: data.access_token });
  response.cookies.set(STEPUP_COOKIE, '', { ...stepUpCookieOptions(), maxAge: 0 });
  return response;
}
