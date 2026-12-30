import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError } from '../../../../lib/bff';
import {
  OAUTH_COOKIE,
  attemptCookieOptions,
  authorizeUrl,
  callbackUrl,
  challengeFor,
  createAttempt,
  encodeAttempt,
} from '../../../../lib/oauth';

/**
 * Starts "Sign in with Google".
 *
 * The browser asks here, gets a URL, and is sent to it. The PKCE verifier and the flow id go
 * into an HttpOnly cookie on the way out, so the callback can prove the answer belongs to the
 * attempt this browser started.
 *
 * The redirect target is built from the request's own Origin, which the CSRF check has already
 * matched against the host the browser used. Behind Railway's proxy the forwarded host is not
 * a reliable way to guess a public URL; the browser's Origin is what Google will actually call.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const supabaseUrl = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');
  }

  const origin = request.headers.get('origin');
  if (!origin) return jsonError(400, 'ORIGIN_REQUIRED', 'Origin header is required');

  const attempt = createAttempt(new URL(request.url).searchParams.get('next'));
  const response = NextResponse.json({
    url: authorizeUrl({
      supabaseUrl,
      redirectTo: callbackUrl(origin, attempt.flow),
      challenge: challengeFor(attempt.verifier),
      flow: attempt.flow,
    }),
  });
  response.cookies.set(OAUTH_COOKIE, encodeAttempt(attempt), attemptCookieOptions());
  return response;
}
