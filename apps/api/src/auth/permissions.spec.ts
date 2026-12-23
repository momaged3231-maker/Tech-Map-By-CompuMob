import { ForbiddenException } from '@nestjs/common';
import { assertCan, can } from './permissions';

describe('permission matrix (ADR-P0-011)', () => {
  const all = ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer', 'technician', 'viewer', 'auditor'];

  it('lets every role read customers and sites', () => {
    for (const role of all) {
      expect(can(role, 'customer', 'read')).toBe(true);
      expect(can(role, 'site', 'read')).toBe(true);
    }
  });

  it('lets owner, admin, it_manager and engineer create and update', () => {
    for (const role of ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer']) {
      expect(can(role, 'customer', 'create')).toBe(true);
      expect(can(role, 'customer', 'update')).toBe(true);
      expect(can(role, 'site', 'create')).toBe(true);
    }
  });

  it('refuses create and update for technician, viewer and auditor', () => {
    for (const role of ['technician', 'viewer', 'auditor']) {
      expect(can(role, 'customer', 'create')).toBe(false);
      expect(can(role, 'site', 'update')).toBe(false);
    }
  });

  it('applies the same matrix to projects and locations', () => {
    for (const role of all) {
      expect(can(role, 'project', 'read')).toBe(true);
      expect(can(role, 'location', 'read')).toBe(true);
    }
    for (const role of ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer']) {
      expect(can(role, 'project', 'create')).toBe(true);
      expect(can(role, 'location', 'update')).toBe(true);
    }
    for (const role of ['technician', 'viewer', 'auditor']) {
      expect(can(role, 'project', 'create')).toBe(false);
      expect(can(role, 'location', 'update')).toBe(false);
    }
  });

  it('applies the same matrix to assets, interfaces and addresses', () => {
    for (const role of all) {
      expect(can(role, 'asset', 'read')).toBe(true);
      expect(can(role, 'interface', 'read')).toBe(true);
      expect(can(role, 'address', 'read')).toBe(true);
    }
    for (const role of ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer']) {
      expect(can(role, 'asset', 'create')).toBe(true);
      expect(can(role, 'interface', 'update')).toBe(true);
      expect(can(role, 'address', 'create')).toBe(true);
    }
    for (const role of ['technician', 'viewer', 'auditor']) {
      expect(can(role, 'asset', 'create')).toBe(false);
      expect(can(role, 'address', 'update')).toBe(false);
    }
  });

  it('applies the same matrix to documents and diagrams', () => {
    for (const role of all) {
      expect(can(role, 'document', 'read')).toBe(true);
      expect(can(role, 'diagram', 'read')).toBe(true);
    }
    for (const role of ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer']) {
      expect(can(role, 'document', 'create')).toBe(true);
      expect(can(role, 'diagram', 'update')).toBe(true);
    }
    for (const role of ['technician', 'viewer', 'auditor']) {
      expect(can(role, 'document', 'create')).toBe(false);
      expect(can(role, 'diagram', 'update')).toBe(false);
    }
  });

  it('applies the same matrix to networks, VLANs and connections', () => {
    for (const role of all) {
      expect(can(role, 'network', 'read')).toBe(true);
      expect(can(role, 'vlan', 'read')).toBe(true);
      expect(can(role, 'connection', 'read')).toBe(true);
    }
    for (const role of ['tenant_owner', 'tenant_admin', 'it_manager', 'engineer']) {
      expect(can(role, 'network', 'create')).toBe(true);
      expect(can(role, 'vlan', 'update')).toBe(true);
      expect(can(role, 'connection', 'create')).toBe(true);
    }
    for (const role of ['technician', 'viewer', 'auditor']) {
      expect(can(role, 'network', 'create')).toBe(false);
      expect(can(role, 'connection', 'update')).toBe(false);
    }
  });

  it('keeps membership administration to owners and admins', () => {
    for (const role of ['tenant_owner', 'tenant_admin']) {
      expect(can(role, 'membership', 'read')).toBe(true);
      expect(can(role, 'membership', 'create')).toBe(true);
      expect(can(role, 'membership', 'update')).toBe(true);
    }
    for (const role of ['it_manager', 'engineer', 'technician', 'viewer', 'auditor']) {
      expect(can(role, 'membership', 'read')).toBe(false);
      expect(can(role, 'membership', 'create')).toBe(false);
      expect(can(role, 'membership', 'update')).toBe(false);
    }
  });

  it('denies an unknown role everything', () => {
    expect(can('some_new_role', 'customer', 'read')).toBe(false);
  });

  it('raises PERMISSION_DENIED with a stable code', () => {
    try {
      assertCan('viewer', 'customer', 'create');
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({ code: 'PERMISSION_DENIED' });
    }
  });
});
