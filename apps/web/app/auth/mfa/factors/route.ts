import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError, REFRESH_COOKIE, refreshCookieOptions } from '../../../../lib/bff';
import { supabaseServer } from '../../../../lib/supabase-server';

/**
 * Lists the signed-in user's MFA factors so the client knows whether to offer
 * enrolment or a step-up challenge. Read-only, but it refreshes the session, so
 * it keeps the CSRF guard: the custom header is required, and an Origin that is
 * present must match. It cannot require an Origin, because browsers do not send
 * one on a same-origin GET.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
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

  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) return jsonError(400, 'MFA_LIST_FAILED', error.message);

  const response = NextResponse.json({
    factors: (data?.all ?? []).map((factor) => ({
      id: factor.id,
      friendlyName: factor.friendly_name ?? null,
      factorType: factor.factor_type,
      status: factor.status,
    })),
  });
  response.cookies.set(REFRESH_COOKIE, refreshed.session.refresh_token, refreshCookieOptions());
  return response;
}
