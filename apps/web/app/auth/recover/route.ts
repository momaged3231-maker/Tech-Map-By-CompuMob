import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, jsonError, readJson } from '../../../lib/bff';
import { supabaseServer } from '../../../lib/supabase-server';

interface RecoverBody {
  email?: string;
}

/**
 * Starts a password reset.
 *
 * The answer is the same whether or not the address has an account: a reset screen
 * that says "no such user" is a free way to find out who works here, so this one
 * always claims the mail is on its way. A rate limit is the single exception, because
 * it says nothing about the address.
 *
 * Supabase sends the mail. Its link comes back to /reset-password with the recovery
 * session in the URL fragment, which the page reads and posts to /auth/update-password.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrf = checkOrigin(request);
  if (csrf) return csrf;

  const body = await readJson<RecoverBody>(request);
  const email = body?.email?.trim();
  if (!email) return jsonError(400, 'VALIDATION_ERROR', 'email is required');

  const supabase = supabaseServer();
  if (!supabase) return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication is not configured');

  const origin = request.headers.get('origin') ?? new URL(request.url).origin;
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reset-password`,
  });

  if (error && error.status === 429) {
    return jsonError(429, 'RATE_LIMITED', 'Too many reset requests. Try again in a few minutes.');
  }

  return NextResponse.json({ status: 'sent' });
}
