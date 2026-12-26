import { ForbiddenException } from '@nestjs/common';
import { assertMayManageCredential, assertMayRevealCredential, mayRevealCredential } from './credentials.policy';

describe('credential policy', () => {
  it('lets a technician reveal, because he is the one on the visit', () => {
    expect(mayRevealCredential('technician')).toBe(true);
  });

  it('stops a viewer and an auditor revealing', () => {
    expect(() => assertMayRevealCredential('viewer')).toThrow(ForbiddenException);
    expect(() => assertMayRevealCredential('auditor')).toThrow(ForbiddenException);
  });

  it('stops a technician storing or removing one', () => {
    expect(() => assertMayManageCredential('technician')).toThrow(ForbiddenException);
  });

  it('refuses a role nobody listed', () => {
    expect(() => assertMayManageCredential('intern')).toThrow(ForbiddenException);
    expect(mayRevealCredential('intern')).toBe(false);
  });
});
