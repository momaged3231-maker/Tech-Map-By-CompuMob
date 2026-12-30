import { Injectable, UnauthorizedException } from '@nestjs/common';
import { getRequestId } from '../common/http/request-id';
import { type RequestContext } from '../common/request-context';
import { assertSecondFactorSatisfied } from './mfa.policy';
import { MembershipRepository } from './membership.repository';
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
  constructor(
    private readonly tenants: TenantContextService,
    private readonly memberships: MembershipRepository,
  ) {}

  async fromRequest(request: AuthenticatedRequest): Promise<RequestContext> {
    const auth = request.auth;
    if (!auth) throw new UnauthorizedException('Missing bearer token');
    const header = request.headers['x-tenant-id'];
    const requested = typeof header === 'string' ? header : Array.isArray(header) ? header[0] : undefined;
    const tenant = await this.tenants.resolve(auth, requested);
    // The second factor belongs to the person, not the role (ADR-0035): the gate asks the
    // caller's own setting, and with it off nothing is challenged.
    assertSecondFactorSatisfied(await this.memberships.secondFactorEnabled(auth.sub), auth.aal);
    return {
      userId: auth.sub,
      aal: auth.aal,
      tenantId: tenant.tenantId,
      role: tenant.role,
      requestId: getRequestId(request),
    };
  }
}
