import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { RequestWithId } from '../../../common/http/request-id';
import { UnitOfWork } from '../../../database/unit-of-work';
import { hashSecret, SITE_TOKEN_PREFIX } from '../application/connector-secrets';

/** What a site token establishes: one tenant, one site, one credential row. */
export interface ConnectorContext {
  tenantId: string;
  siteId: string;
  tokenId: string;
}

export interface ConnectorRequest extends RequestWithId {
  connector?: ConnectorContext;
}

interface ResolvedToken {
  token_id: string;
  tenant_id: string;
  site_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

/**
 * The connector's own door.
 *
 * This is deliberately a second, separate guard: a site token authenticates only
 * /connector/*, a user access token is rejected by /connector/*, and the two code paths
 * share nothing. A mistake in one cannot widen the other, which is the property the
 * spec asks for in §6.5.
 *
 * The token is resolved through one narrow SECURITY DEFINER function, because the
 * credential is what establishes the tenant and row-level security has no claim to work
 * with yet.
 */
@Injectable()
export class ConnectorAuthGuard implements CanActivate {
  constructor(@Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ConnectorRequest>();
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !header.toLowerCase().startsWith('bearer ')) {
      throw new UnauthorizedException('Missing connector token');
    }

    const token = header.slice(7).trim();
    if (!token.startsWith(SITE_TOKEN_PREFIX)) {
      // A user token reaching this route is a client bug, and it must not fall through
      // to the user guard by accident.
      throw new UnauthorizedException('A connector token is required on this route');
    }
    if (!this.unitOfWork) throw new UnauthorizedException('Database is not configured');

    const resolved = await this.unitOfWork.withUserContext({ sub: 'connector' }, async (client: PoolClient) => {
      const { rows } = await client.query<ResolvedToken>('select * from resolve_connector_token($1)', [
        hashSecret(token),
      ]);
      return rows[0] ?? null;
    });

    if (!resolved) throw new UnauthorizedException('Unknown connector token');
    if (resolved.revoked_at) {
      throw new UnauthorizedException({ code: 'TOKEN_REVOKED', message: 'This connector token was revoked' });
    }
    if (new Date(resolved.expires_at).getTime() <= Date.now()) {
      throw new UnauthorizedException({ code: 'TOKEN_EXPIRED', message: 'This connector token has expired' });
    }

    request.connector = {
      tenantId: resolved.tenant_id,
      siteId: resolved.site_id,
      tokenId: resolved.token_id,
    };
    return true;
  }
}
