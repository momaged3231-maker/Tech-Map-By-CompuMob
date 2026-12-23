import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { RequestWithId } from '../common/http/request-id';
import { TOKEN_VERIFIER, type TokenVerifier, type VerifiedToken } from './token-verifier.port';

export interface AuthenticatedRequest extends RequestWithId {
  auth?: VerifiedToken;
}

/** Requires a valid Bearer access token and exposes its claims on the request. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(TOKEN_VERIFIER) private readonly verifier: TokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !header.toLowerCase().startsWith('bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }
    const token = header.slice(7).trim();
    if (!token) throw new UnauthorizedException('Missing bearer token');

    request.auth = await this.verifier.verify(token);
    return true;
  }
}
