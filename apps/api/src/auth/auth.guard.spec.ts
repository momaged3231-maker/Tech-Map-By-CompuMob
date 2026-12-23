import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { AuthGuard, type AuthenticatedRequest } from './auth.guard';
import type { TokenVerifier, VerifiedToken } from './token-verifier.port';

const verified: VerifiedToken = {
  sub: 'user-1',
  email: 'user@example.test',
  aal: 'aal1',
  role: 'authenticated',
  issuedAt: 1,
  expiresAt: 2,
};

function context(request: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request as AuthenticatedRequest }),
  } as unknown as ExecutionContext;
}

const verifier: TokenVerifier = {
  verify: async (token) => {
    if (token === 'good') return verified;
    throw new UnauthorizedException('Invalid or expired token');
  },
};

describe('AuthGuard (unit)', () => {
  const guard = new AuthGuard(verifier);

  it('rejects a request with no authorization header', async () => {
    await expect(guard.canActivate(context({ headers: {} } as never))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a non-bearer scheme', async () => {
    await expect(
      guard.canActivate(context({ headers: { authorization: 'Basic abc' } } as never)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an empty bearer token', async () => {
    await expect(
      guard.canActivate(context({ headers: { authorization: 'Bearer   ' } } as never)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a token the verifier refuses', async () => {
    await expect(
      guard.canActivate(context({ headers: { authorization: 'Bearer bad' } } as never)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches the verified claims and allows the request', async () => {
    const request = { headers: { authorization: 'Bearer good' } } as unknown as AuthenticatedRequest;
    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(request.auth).toEqual(verified);
  });
});
