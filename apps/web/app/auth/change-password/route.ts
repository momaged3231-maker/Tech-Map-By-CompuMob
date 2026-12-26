import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError, readJson } from '../../../lib/bff';
import { passwordProblem } from '../../../lib/password-policy';
import { supabaseServer } from '../../../lib/supabase-server';
import { REFRESH_COOKIE, refreshCookieOptions } from '../../../lib/bff';

interface ChangeBody {
  password?: string;
}

/**
 * Sets a new password for the person who is already signed in.
 *
 * The forced-change screen posts here, because the browser holds a session cookie and
 * the API holds no password. The rule is applied here, on the server, before the
 * identity provider is asked: a caller that skips our screen still cannot set a
 * password the rule refuses.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return jsonError(401, 'NO_SESSION', 'Sign in again to change your password');

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const session = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  if (session.error || !session.data.session) {
    return jsonError(401, 'SESSION_EXPIRED', 'Sign in again to change your password');
  }

  const body = await readJson<ChangeBody>(request);
  const password = body?.password ?? '';
  const problem = passwordProblem(password, session.data.user?.email ?? null);
  if (problem) return jsonError(400, 'PASSWORD_TOO_WEAK', problem);

  const updated = await supabase.auth.updateUser({ password });
  if (updated.error) {
    // An account with two-factor cannot change its password on an aal1 session. Say
    // what to do instead of passing the provider's sentence through: the change
    // screen is the only screen this person can reach, so a dead end here is a
    // locked account.
    if (/aal2/i.test(updated.error.message)) {
      return jsonError(
        403,
        'MFA_REQUIRED',
        'Enter your two-factor code first, then choose the new password.',
      );
    }
    return jsonError(400, 'PASSWORD_REJECTED', updated.error.message);
  }

  const response = NextResponse.json({ status: 'updated' });
  response.cookies.set(REFRESH_COOKIE, session.data.session.refresh_token, refreshCookieOptions());
  return response;
}
