import { ForbiddenException, Injectable } from '@nestjs/common';
import type { VerifiedToken } from './token-verifier.port';
import { MembershipRepository } from './membership.repository';
import { PASSWORD_POLICY_VERSION } from '@techmap/contracts';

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
    // A password the app has never checked sends the person to the change screen
    // first. This is the one funnel every tenant-scoped call passes through, so the
    // refusal cannot be forgotten in a new controller; /me and the change endpoint
    // do not come through here, which is what makes the screen reachable.
    const policy = await this.memberships.passwordPolicyVersion(auth.sub);
    if (policy < PASSWORD_POLICY_VERSION) {
      throw new ForbiddenException({
        message: 'Set a new password before using TechMap',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }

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
