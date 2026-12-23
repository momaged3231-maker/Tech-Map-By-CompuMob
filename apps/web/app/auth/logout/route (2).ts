import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, REFRESH_COOKIE, refreshCookieOptions } from '../../../lib/bff';
import { supabaseServer } from '../../../lib/supabase-server';

/** Revokes the session server-side (global scope) and clears the cookie. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  const supabase = supabaseServer();
  if (supabase && refreshToken) {
    const { data } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
    if (data.session) {
      await supabase.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
      await supabase.auth.signOut({ scope: 'global' });
    }
  }

  const response = new NextResponse(null, { status: 204 });
  response.cookies.set(REFRESH_COOKIE, '', { ...refreshCookieOptions(), maxAge: 0 });
  return response;
}
