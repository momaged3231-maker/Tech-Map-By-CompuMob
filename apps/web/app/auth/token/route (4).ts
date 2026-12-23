import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError, REFRESH_COOKIE, refreshCookieOptions } from '../../../lib/bff';
import { supabaseServer } from '../../../lib/supabase-server';

/**
 * Mints a new access token from the refresh cookie and rotates the cookie. This is
 * the only place a refresh happens, so concurrent tabs converge on one endpoint.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return jsonError(401, 'NO_SESSION', 'No session to refresh');

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) {
    const response = jsonError(401, 'SESSION_EXPIRED', 'Session expired, sign in again');
    response.cookies.set(REFRESH_COOKIE, '', { ...refreshCookieOptions(), maxAge: 0 });
    return response;
  }

  const response = NextResponse.json({
    accessToken: data.session.access_token,
    expiresAt: data.session.expires_at,
  });
  response.cookies.set(REFRESH_COOKIE, data.session.refresh_token, refreshCookieOptions());
  return response;
}
