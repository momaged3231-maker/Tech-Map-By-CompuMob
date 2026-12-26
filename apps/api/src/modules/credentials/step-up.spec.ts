import { STEP_UP_MAX_AGE_SECONDS, stepUpFromToken } from './step-up';
import type { VerifiedToken } from '../../auth/token-verifier.port';

const CALLER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const NOW = 1_800_000_000;

function token(overrides: Partial<VerifiedToken> = {}): VerifiedToken {
  return {
    sub: CALLER,
    aal: 'aal1',
    role: 'authenticated',
    issuedAt: NOW - 10,
    expiresAt: NOW + 3000,
    authenticatedAt: NOW - 30,
    ...overrides,
  };
}

describe('step-up', () => {
  it('accepts a re-authentication inside the five minutes', () => {
    expect(stepUpFromToken(token(), CALLER, NOW)).toEqual({ ok: true, userId: CALLER, authenticatedAt: NOW - 30 });
  });

  it('refuses one older than five minutes, even though the session is still valid', () => {
    const stale = token({ authenticatedAt: NOW - STEP_UP_MAX_AGE_SECONDS - 1 });
    expect(stepUpFromToken(stale, CALLER, NOW)).toEqual({ ok: false, reason: 'stale' });
  });

  it('refuses a token that does not say when the person authenticated', () => {
    const silent = token();
    delete (silent as { authenticatedAt?: number }).authenticatedAt;
    expect(stepUpFromToken(silent, CALLER, NOW)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('refuses another user stepping up for this one', () => {
    expect(stepUpFromToken(token({ sub: 'someone-else' }), CALLER, NOW)).toEqual({ ok: false, reason: 'wrong_user' });
  });

  it('tolerates a small clock skew into the future', () => {
    expect(stepUpFromToken(token({ authenticatedAt: NOW + 5 }), CALLER, NOW).ok).toBe(true);
  });
});
