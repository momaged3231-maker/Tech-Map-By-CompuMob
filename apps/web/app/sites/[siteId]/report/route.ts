import { NextResponse, type NextRequest } from 'next/server';
import { REFRESH_COOKIE, refreshCookieOptions } from '../../../../lib/bff';
import { getApiBaseUrl } from '../../../../lib/env';
import { supabaseServer } from '../../../../lib/supabase-server';

/**
 * Serves the printable site report on the web origin.
 *
 * The access token lives in the page's memory, so a plain link to the API cannot
 * carry it. This route mints one from the HttpOnly refresh cookie, calls the API,
 * and hands the HTML back on the same origin, which is what lets the report open in
 * a new tab and print.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ siteId: string }> },
): Promise<NextResponse> {
  const { siteId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(siteId)) {
    return NextResponse.json({ error: { code: 'BAD_SITE_ID', message: 'Not a site id' } }, { status: 400 });
  }

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return signInAgain(request);

  const supabase = supabaseServer();
  if (!supabase) {
    return NextResponse.json(
      { error: { code: 'AUTH_NOT_CONFIGURED', message: 'Authentication is not configured' } },
      { status: 503 },
    );
  }

  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) return signInAgain(request);

  let upstream: Response;
  try {
    upstream = await fetch(`${getApiBaseUrl()}/api/v1/sites/${siteId}/report.html`, {
      headers: { authorization: `Bearer ${data.session.access_token}` },
      cache: 'no-store',
    });
  } catch {
    return new NextResponse('The API did not answer. Try again in a moment.', {
      status: 502,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  if (!upstream.ok) {
    const body = await upstream.text();
    return new NextResponse(body || 'The report could not be produced.', {
      status: upstream.status,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const response = new NextResponse(await upstream.text(), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // A client document must not sit in a shared cache.
      'cache-control': 'private, no-store',
    },
  });
  response.cookies.set(REFRESH_COOKIE, data.session.refresh_token, refreshCookieOptions());
  return response;
}

function signInAgain(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = '/signin';
  url.search = '';
  return NextResponse.redirect(url, 303);
}
