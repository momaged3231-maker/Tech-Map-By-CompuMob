import { NextResponse, type NextRequest } from 'next/server';
import {
  checkOrigin,
  jsonError,
  readJson,
  REFRESH_COOKIE,
  refreshCookieOptions,
} from '../../../../lib/bff';
import { supabaseServer } from '../../../../lib/supabase-server';

interface VerifyBody {
  factorId?: string;
  code?: string;
}

/** Completes a TOTP challenge and returns an aal2 access token. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const body = await readJson<VerifyBody>(request);
  if (!body?.factorId || !body.code) {
    return jsonError(400, 'VALIDATION_ERROR', 'factorId and code are required');
  }

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return jsonError(401, 'NO_SESSION', 'No session');

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession({
    refresh_token: refreshToken,
  });
  if (refreshError || !refreshed.session) return jsonError(401, 'SESSION_EXPIRED', 'Session expired');

  const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
    factorId: body.factorId,
  });
  if (challengeError) return jsonError(400, 'MFA_CHALLENGE_FAILED', challengeError.message);

  const { data, error } = await supabase.auth.mfa.verify({
    factorId: body.factorId,
    challengeId: challenge.id,
    code: body.code,
  });
  if (error || !data) return jsonError(401, 'MFA_CODE_REJECTED', error?.message ?? 'Code rejected');

  const response = NextResponse.json({
    accessToken: data.access_token,
    // The verify response carries expires_in (seconds), not an absolute time.
    expiresAt: Math.floor(Date.now() / 1000) + data.expires_in,
  });
  response.cookies.set(REFRESH_COOKIE, data.refresh_token, refreshCookieOptions());
  return response;
}
