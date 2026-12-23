import { ForbiddenException } from '@nestjs/common';

/** Roles that must present a verified second factor (D-02, ADR-P0-002). */
export const MFA_REQUIRED_ROLES = ['tenant_owner', 'tenant_admin'] as const;

/** Roles the policy recognises as non-privileged at aal1. */
export const AAL1_ROLES = ['viewer', 'auditor', 'technician', 'engineer', 'it_manager'] as const;

/**
 * Fail closed: an unknown role is treated as privileged, so a role added later
 * cannot accidentally skip the second factor.
 */
export function isPrivilegedRole(role: string): boolean {
  if ((MFA_REQUIRED_ROLES as readonly string[]).includes(role)) return true;
  return !(AAL1_ROLES as readonly string[]).includes(role);
}

export function assertAalSatisfiesRole(role: string, aal: 'aal1' | 'aal2'): void {
  if (isPrivilegedRole(role) && aal !== 'aal2') {
    throw new ForbiddenException({ message: 'Multi-factor step-up required', code: 'MFA_REQUIRED' });
  }
}
