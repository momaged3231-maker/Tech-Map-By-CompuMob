import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError, readJson, REFRESH_COOKIE, refreshCookieOptions } from '../../../lib/bff';
import { supabaseServer } from '../../../lib/supabase-server';

interface SignupBody {
  email?: string;
  password?: string;
}

/**
 * Creates an account. When the project requires email confirmation there is no
 * session yet, so the response says so instead of pretending the user is signed in.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const body = await readJson<SignupBody>(request);
  if (!body?.email || !body.password) {
    return jsonError(400, 'VALIDATION_ERROR', 'email and password are required');
  }

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const { data, error } = await supabase.auth.signUp({ email: body.email, password: body.password });
  if (error) return jsonError(error.status ?? 400, 'SIGNUP_FAILED', error.message);

  if (!data.session) {
    return NextResponse.json({ status: 'confirmation_required', userId: data.user?.id ?? null });
  }

  const response = NextResponse.json({
    status: 'signed_in',
    accessToken: data.session.access_token,
    expiresAt: data.session.expires_at,
    userId: data.user?.id,
  });
  response.cookies.set(REFRESH_COOKIE, data.session.refresh_token, refreshCookieOptions());
  return response;
}
