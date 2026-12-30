import { NextResponse, type NextRequest } from 'next/server';
import { REFRESH_COOKIE, refreshCookieOptions } from '../../../lib/bff';
import {
  OAUTH_COOKIE,
  attemptCookieOptions,
  decodeAttempt,
  parseSession,
  tokenRequest,
} from '../../../lib/oauth';

/**
 * Where Google comes back to.
 *
 * A top-level browser navigation, so there is no Origin header and no custom header to check:
 * the attempt cookie is the proof that this browser started the flow, and the flow id in the
 * URL has to match it. Everything that can go wrong ends on the sign-in screen with a code the
 * person can read, never on a blank page or a stack trace.
 *
 * The exchange itself is server-to-server. What comes back is a refresh token, which goes into
 * the same HttpOnly cookie a password sign-in uses; the access token is deliberately dropped
 * here, because the app mints one from the cookie when a screen first needs it. So Google
 * sign-in lands in exactly the same session the rest of the product already understands.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = request.nextUrl;
  const origin = url.origin;

  const back = (code: string) => {
    const response = NextResponse.redirect(new URL(`/signin?error=${code}`, origin));
    // One attempt, one use, whether it worked or not.
    response.cookies.set(OAUTH_COOKIE, '', { ...attemptCookieOptions(), maxAge: 0 });
    return response;
  };

  const attempt = decodeAttempt(request.cookies.get(OAUTH_COOKIE)?.value);
  if (!attempt) return back('state');

  // The person pressed "Cancel" at Google, or the provider refused for its own reasons.
  if (url.searchParams.get('error')) return back('denied');

  const flow = url.searchParams.get('flow');
  if (!flow || flow !== attempt.flow) return back('state');

  const authCode = url.searchParams.get('code');
  if (!authCode) return back('exchange');

  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return back('config');

  const { url: tokenUrl, init } = tokenRequest({
    supabaseUrl,
    publishableKey,
    authCode,
    codeVerifier: attempt.verifier,
  });

  let payload: unknown = null;
  try {
    const answer = await fetch(tokenUrl, init);
    payload = await answer.json().catch(() => null);
  } catch {
    return back('exchange');
  }

  const session = parseSession(payload);
  if (!session) return back('exchange');

  const response = NextResponse.redirect(new URL(attempt.next, origin));
  response.cookies.set(REFRESH_COOKIE, session.refreshToken, refreshCookieOptions());
  response.cookies.set(OAUTH_COOKIE, '', { ...attemptCookieOptions(), maxAge: 0 });
  return response;
}
