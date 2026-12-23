import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError, REFRESH_COOKIE, refreshCookieOptions } from '../../../../lib/bff';
import { supabaseServer } from '../../../../lib/supabase-server';

/**
 * Starts TOTP enrolment for the signed-in user. The secret is returned once, to
 * this authenticated same-origin response, and never stored server-side.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return jsonError(401, 'NO_SESSION', 'No session');

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession({
    refresh_token: refreshToken,
  });
  if (refreshError || !refreshed.session) return jsonError(401, 'SESSION_EXPIRED', 'Session expired');

  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
  if (error) return jsonError(400, 'MFA_ENROLL_FAILED', error.message);

  const response = NextResponse.json({
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
    uri: data.totp.uri,
  });
  // Rotation happened during the refresh above, so persist the new refresh token.
  response.cookies.set(REFRESH_COOKIE, refreshed.session.refresh_token, refreshCookieOptions());
  return response;
}
