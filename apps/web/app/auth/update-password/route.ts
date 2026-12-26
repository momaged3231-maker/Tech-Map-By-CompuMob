import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError, readJson } from '../../../lib/bff';
import { passwordProblem } from '../../../lib/password-policy';
import { supabaseServer } from '../../../lib/supabase-server';

interface UpdateBody {
  accessToken?: string;
  refreshToken?: string;
  password?: string;
}

/**
 * Sets a new password for the session a reset link produced.
 *
 * The tokens arrive from the page, which read them out of the link's fragment and
 * then cleared the address bar. Nothing is stored: the session is used for this one
 * call, the password is changed, and the session is revoked, so a link that was
 * already used cannot be used again even if it is still in a browser's history.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const body = await readJson<UpdateBody>(request);
  const { accessToken, refreshToken } = body ?? {};
  if (!accessToken || !refreshToken) {
    return jsonError(400, 'VALIDATION_ERROR', 'the recovery session is missing');
  }

  const password = body?.password ?? '';
  const problem = passwordProblem(password);
  if (problem) return jsonError(400, 'VALIDATION_ERROR', problem);

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const session = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (session.error || !session.data.session) {
    return jsonError(
      401,
      'RECOVERY_SESSION_INVALID',
      'That reset link has expired or was already used. Request a new one.',
    );
  }

  const updated = await supabase.auth.updateUser({ password });
  if (updated.error) {
    return jsonError(400, 'PASSWORD_REJECTED', updated.error.message);
  }

  // The link did its job. Revoke the session it created so the tokens in it stop
  // working, and the person signs in with the password they just chose.
  await supabase.auth.signOut({ scope: 'global' }).catch(() => undefined);

  return NextResponse.json({ status: 'updated' });
}
