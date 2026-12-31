import { ForbiddenException } from '@nestjs/common';

export type Resource =
  | 'customer'
  | 'site'
  | 'project'
  | 'location'
  | 'asset'
  | 'interface'
  | 'address'
  | 'document'
  | 'diagram'
  | 'network'
  | 'vlan'
  | 'connection'
  | 'membership'
  | 'audit'
  | 'credential'
  | 'router'
  | 'remote';
export type Action = 'read' | 'create' | 'update';

/**
 * ADR-P0-011. Owner and admin do everything, IT Manager and Engineer create and
 * edit, Technician, Viewer and Auditor read. No role may delete anything.
 *
 * An unknown role is denied rather than assumed harmless: the check is an
 * allowlist per action, so a role added later gets nothing until it is listed.
 */
const MATRIX: Readonly<Record<Resource, Readonly<Record<Action, readonly string[]>>>> = {
  /**
   * A stored device credential. Reading means seeing that one exists and its
   * username, which is harmless and useful; the secret is behind the reveal
   * endpoint, whose roles live in credentials.policy.ts. Delete is the one action
   * this matrix cannot express, so it is checked there too.
   */
  credential: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  customer: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  site: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  project: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  location: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  asset: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  interface: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  address: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  document: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  diagram: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  network: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  vlan: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  connection: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  // Membership is administration, not documentation: only an owner or an admin.
  membership: {
    read: ['tenant_owner', 'tenant_admin'],
    create: ['tenant_owner', 'tenant_admin'],
    update: ['tenant_owner', 'tenant_admin'],
  },
  // The audit trail is a read-only record of what everyone in the tenant did, so
  // everyone in the tenant can read it. Nothing is written through this resource:
  // the rows come from the audit port, inside the mutation's own transaction.
  audit: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: [],
    update: [],
  },
  // Router management: reading a device's capabilities is as harmless as any
  // read; queueing a command or a schedule is a write, and the actions that
  // change a device need an explicit confirm from the requester.
  router: {
    read: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'],
    create: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
    update: ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer'],
  },
  // Remote desktop: opening a window into a client's machine is an owner's or an admin's act,
  // not an engineer's. Reading is the same two roles, because the only thing to read is the
  // session the person themselves just opened. Every session is audited in the service.
  remote: {
    read: ['tenant_owner', 'tenant_admin'],
    create: ['tenant_owner', 'tenant_admin'],
    update: ['tenant_owner', 'tenant_admin'],
  },
};

export function can(role: string, resource: Resource, action: Action): boolean {
  return MATRIX[resource][action].includes(role);
}

export function assertCan(role: string, resource: Resource, action: Action): void {
  if (!can(role, resource, action)) {
    throw new ForbiddenException({
      message: `Role ${role} may not ${action} ${resource}s`,
      code: 'PERMISSION_DENIED',
    });
  }
}
