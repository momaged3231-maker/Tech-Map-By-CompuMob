import type { TenantClaims } from '../database/unit-of-work';

/** Everything a use case needs about the caller, assembled by RequestContextFactory. */
export interface RequestContext {
  userId: string;
  aal: 'aal1' | 'aal2';
  tenantId: string;
  role: string;
  requestId: string;
}

export function claimsFor(context: RequestContext): TenantClaims {
  return {
    sub: context.userId,
    tenant_id: context.tenantId,
    role: 'authenticated',
    aal: context.aal,
  };
}
