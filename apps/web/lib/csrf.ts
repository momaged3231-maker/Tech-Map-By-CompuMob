/**
 * CSRF decision for the cookie-authenticated BFF endpoints.
 *
 * Kept free of framework imports so the rules can be unit-tested without
 * booting Next: `tests/web/csrf.test.mjs` imports this module directly.
 *
 * The rule differs by method on purpose. Browsers send Origin on every
 * state-changing request, so a missing Origin there means the request did not
 * come from a page we trust and is refused. Browsers never send Origin on a
 * same-origin GET or HEAD, so requiring it on a read makes the endpoint
 * unreachable from our own screens; safe methods are instead held to the
 * custom header, which a cross-site page cannot set without a CORS preflight
 * this app never answers. An Origin that is present is always checked, so a
 * cross-site read is still refused.
 */

export const BFF_HEADER = 'x-techmap-bff';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface CsrfProblem {
  code: string;
  message: string;
}

export interface CsrfInput {
  /** Request method, any case. */
  method: string;
  /** Reads a request header by name, case-insensitively, or null. */
  header: (name: string) => string | null;
  /** Comma-separated extra origins allowed in addition to the request host. */
  allowedOrigins?: string;
}

export function csrfProblem({ method, header, allowedOrigins = '' }: CsrfInput): CsrfProblem | null {
  if (header(BFF_HEADER) !== '1') {
    return { code: 'CSRF_HEADER_MISSING', message: 'Missing required request header' };
  }

  const fetchSite = header('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin') {
    return { code: 'CSRF_CROSS_SITE', message: 'Cross-site request rejected' };
  }

  const origin = header('origin');
  const safe = SAFE_METHODS.has(method.toUpperCase());

  if (!origin) {
    if (safe) return null;
    return { code: 'CSRF_ORIGIN_MISSING', message: 'Missing Origin header' };
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return { code: 'CSRF_ORIGIN_INVALID', message: 'Invalid Origin header' };
  }

  const allowed = allowedOrigins
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (originHost !== header('host') && !allowed.includes(origin)) {
    return { code: 'CSRF_ORIGIN_REJECTED', message: 'Origin not allowed' };
  }

  return null;
}
