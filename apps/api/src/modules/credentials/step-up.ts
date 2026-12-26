import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/auth.guard';
import { TOKEN_VERIFIER, type TokenVerifier, type VerifiedToken } from '../../auth/token-verifier.port';

/**
 * How old a re-authentication may be before it stops counting. The requirement is
 * five minutes: a session that was authenticated this morning is not evidence that
 * the person asking for a password right now is the person who owns it.
 */
export const STEP_UP_MAX_AGE_SECONDS = 300;

/** Clock skew allowance, in seconds, for a token minted a moment in the future. */
const SKEW_SECONDS = 30;

export const STEP_UP_HEADER = 'x-techmap-step-up';

export type StepUpResult =
  | { ok: true; userId: string; authenticatedAt: number }
  | { ok: false; reason: 'missing' | 'invalid' | 'wrong_user' | 'stale' };

export function stepUpFromToken(
  token: VerifiedToken,
  callerUserId: string,
  nowSeconds: number,
): StepUpResult {
  if (token.sub !== callerUserId) return { ok: false, reason: 'wrong_user' };
  const authenticatedAt = token.authenticatedAt;
  if (typeof authenticatedAt !== 'number' || !Number.isFinite(authenticatedAt) || authenticatedAt <= 0) {
    // A token that does not say when the person last proved who they are cannot
    // stand in for a fresh step-up.
    return { ok: false, reason: 'invalid' };
  }
  const age = nowSeconds - authenticatedAt;
  if (age > STEP_UP_MAX_AGE_SECONDS || age < -SKEW_SECONDS) return { ok: false, reason: 'stale' };
  return { ok: true, userId: token.sub, authenticatedAt };
}

/**
 * Verifies the second token a client sends after re-authenticating.
 *
 * Supabase keeps the moment of the last real authentication in the token's `amr`
 * claim, and a refreshed token keeps the old timestamp, so a session that was merely
 * refreshed is refused. The header carries a token, never a password: the API never
 * sees the person's password at all.
 */
@Injectable()
export class StepUpService {
  constructor(@Inject(TOKEN_VERIFIER) private readonly verifier: TokenVerifier) {}

  async check(
    request: AuthenticatedRequest,
    nowSeconds: number = Math.floor(Date.now() / 1000),
  ): Promise<StepUpResult> {
    const caller = request.auth;
    const header = request.headers[STEP_UP_HEADER];
    const token = typeof header === 'string' ? header.trim() : '';
    if (!token) return { ok: false, reason: 'missing' };
    if (!caller) return { ok: false, reason: 'invalid' };

    let verified: VerifiedToken;
    try {
      verified = await this.verifier.verify(token);
    } catch {
      return { ok: false, reason: 'invalid' };
    }
    return stepUpFromToken(verified, caller.sub, nowSeconds);
  }
}
