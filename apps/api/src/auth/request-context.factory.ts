import { Injectable, UnauthorizedException } from '@nestjs/common';
import { getRequestId } from '../common/http/request-id';
import { type RequestContext } from '../common/request-context';
import { assertAalSatisfiesRole } from './mfa.policy';
import { type AuthenticatedRequest } from './auth.guard';
import { TenantContextService } from './tenant-context.service';

/**
 * Turns an authenticated request into the caller context every use case takes.
 *
 * One copy for all controllers: the tenant comes from the caller's memberships
 * (the header only selects between them), and the role is checked against the
 * MFA policy before any use case runs.
 */
@Injectable()
export class RequestContextFactory {
  constructor(private readonly tenants: TenantContextService) {}

  async fromRequest(request: AuthenticatedRequest): Promise<RequestContext> {
    const auth = request.auth;
    if (!auth) throw new UnauthorizedException('Missing bearer token');
    const header = request.headers['x-tenant-id'];
    const requested = typeof header === 'string' ? header : Array.isArray(header) ? header[0] : undefined;
    const tenant = await this.tenants.resolve(auth, requested);
    assertAalSatisfiesRole(tenant.role, auth.aal);
    return {
      userId: auth.sub,
      aal: auth.aal,
      tenantId: tenant.tenantId,
      role: tenant.role,
      requestId: getRequestId(request),
    };
  }
}
