import { ForbiddenException } from '@nestjs/common';

/**
 * Who may handle a stored device credential.
 *
 * ADR-P0-011 says no role deletes anything and the permission matrix has no delete
 * action. This table is the one exception the product owner asked for, so the roles
 * are listed here rather than by widening the matrix for every resource. Unknown
 * roles are refused, so a role added later gets nothing until it is listed.
 */
const MANAGE_ROLES = ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'] as const;

/** A technician is the person on the maintenance visit: he may read a secret, not store one. */
const REVEAL_ROLES = [...MANAGE_ROLES, 'technician'] as const;

function refusal(message: string, code: string): ForbiddenException {
  return new ForbiddenException({ message, code });
}

export function mayManageCredential(role: string): boolean {
  return (MANAGE_ROLES as readonly string[]).includes(role);
}

export function mayRevealCredential(role: string): boolean {
  return (REVEAL_ROLES as readonly string[]).includes(role);
}

export function assertMayManageCredential(role: string): void {
  if (!mayManageCredential(role)) {
    throw refusal('Your role cannot store or remove a device credential', 'CREDENTIAL_FORBIDDEN');
  }
}

export function assertMayRevealCredential(role: string): void {
  if (!mayRevealCredential(role)) {
    throw refusal('Your role cannot reveal a device credential', 'CREDENTIAL_REVEAL_FORBIDDEN');
  }
}
