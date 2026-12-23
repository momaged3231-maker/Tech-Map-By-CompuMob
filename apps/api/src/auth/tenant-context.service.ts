import { ForbiddenException, Injectable } from '@nestjs/common';
import type { VerifiedToken } from './token-verifier.port';
import { MembershipRepository } from './membership.repository';

export interface TenantContext {
  tenantId: string;
  role: string;
}

/**
 * Resolves which tenant a request acts on, from the user's own memberships and
 * never from a client-supplied id alone: the header is only a selector, and a
 * tenant the user is not an active member of is refused.
 */
@Injectable()
export class TenantContextService {
  constructor(private readonly memberships: MembershipRepository) {}

  async resolve(auth: VerifiedToken, requestedTenantId?: string): Promise<TenantContext> {
    const active = (await this.memberships.listForUser(auth.sub)).filter((m) => m.status === 'active');

    if (active.length === 0) {
      throw new ForbiddenException({ message: 'No active tenant membership', code: 'TENANT_REQUIRED' });
    }

    const tenantId = requestedTenantId ?? (active.length === 1 ? active[0]?.tenantId : undefined);
    if (!tenantId) {
      throw new ForbiddenException({ message: 'Tenant context required', code: 'TENANT_REQUIRED' });
    }

    const membership = active.find((m) => m.tenantId === tenantId);
    if (!membership) {
      throw new ForbiddenException({ message: 'Not a member of that tenant', code: 'TENANT_FORBIDDEN' });
    }

    return { tenantId: membership.tenantId, role: membership.role };
  }
}
