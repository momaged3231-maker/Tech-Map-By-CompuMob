import { NextResponse, type NextRequest } from 'next/server';
import { authFailure, checkOrigin, jsonError, readJson, REFRESH_COOKIE, refreshCookieOptions } from '../../../lib/bff';
import { supabaseServer } from '../../../lib/supabase-server';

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

  const response = NextResponse.json({
    accessToken: data.session.access_token,
    expiresAt: data.session.expires_at,
    userId: data.user?.id,
  });
  response.cookies.set(REFRESH_COOKIE, data.session.refresh_token, refreshCookieOptions());
  return response;
}
