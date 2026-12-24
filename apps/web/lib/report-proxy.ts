import { NextResponse, type NextRequest } from 'next/server';
import { REFRESH_COOKIE, refreshCookieOptions } from './bff';
import { getApiBaseUrl } from './env';
import { supabaseServer } from './supabase-server';

/**
 * Fetches a site report from the API on behalf of the signed-in person.
 *
 * The access token lives in the page's memory, so a plain link to the API cannot
 * carry it. This mints one from the HttpOnly refresh cookie, calls the API, and hands
 * the result back on the web origin. Both report renderings (the printable page and
 * the PDF file) go through here, so they cannot drift apart on auth, caching or what
 * happens when the session has expired.
 */
export async function proxySiteReport(
  request: NextRequest,
  siteId: string,
  kind: 'html' | 'pdf',
): Promise<NextResponse> {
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
    upstream = await fetch(`${getApiBaseUrl()}/api/v1/sites/${siteId}/report.${kind}`, {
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

  const headers = new Headers({
    'content-type': kind === 'pdf' ? 'application/pdf' : 'text/html; charset=utf-8',
    // A client document must not sit in a shared cache.
    'cache-control': 'private, no-store',
  });
  const disposition = upstream.headers.get('content-disposition');
  if (disposition) headers.set('content-disposition', disposition);

  // The PDF is bytes, not text: reading it as text would corrupt every non-ASCII
  // byte and the file would no longer open.
  const body = kind === 'pdf' ? await upstream.arrayBuffer() : await upstream.text();

  const response = new NextResponse(body, { status: 200, headers });
  response.cookies.set(REFRESH_COOKIE, data.session.refresh_token, refreshCookieOptions());
  return response;
}

function signInAgain(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = '/signin';
  url.search = '';
  return NextResponse.redirect(url, 303);
}
