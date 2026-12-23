import { ForbiddenException } from '@nestjs/common';
import { assertAalSatisfiesRole, isPrivilegedRole } from './mfa.policy';

describe('mfa policy (unit)', () => {
  it('treats owner and admin as privileged', () => {
    expect(isPrivilegedRole('tenant_owner')).toBe(true);
    expect(isPrivilegedRole('tenant_admin')).toBe(true);
  });

  it('treats the five working roles as non-privileged', () => {
    for (const role of ['viewer', 'auditor', 'technician', 'engineer', 'it_manager']) {
      expect(isPrivilegedRole(role)).toBe(false);
    }
  });

  it('fails closed for an unknown role', () => {
    expect(isPrivilegedRole('something_new')).toBe(true);
  });

  it('rejects aal1 for a privileged role with MFA_REQUIRED', () => {
    try {
      assertAalSatisfiesRole('tenant_owner', 'aal1');
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      const response = (error as ForbiddenException).getResponse() as { code?: string };
      expect(response.code).toBe('MFA_REQUIRED');
    }
  });

  it('accepts aal2 for a privileged role and aal1 for a working role', () => {
    expect(() => assertAalSatisfiesRole('tenant_owner', 'aal2')).not.toThrow();
    expect(() => assertAalSatisfiesRole('viewer', 'aal1')).not.toThrow();
  });
});
