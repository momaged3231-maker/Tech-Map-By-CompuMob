import { ForbiddenException } from '@nestjs/common';
import { TenantContextService } from './tenant-context.service';
import type { MembershipRepository } from './membership.repository';
import type { VerifiedToken } from './token-verifier.port';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const TENANT = '11111111-1111-1111-1111-111111111111';

function token(): VerifiedToken {
  return { sub: USER, aal: 'aal2', role: 'authenticated', issuedAt: 1, expiresAt: 2 };
}

function service(policyVersion: number) {
  const memberships = {
    passwordPolicyVersion: jest.fn().mockResolvedValue(policyVersion),
    listForUser: jest.fn().mockResolvedValue([{ tenantId: TENANT, role: 'tenant_admin', status: 'active' }]),
  };
  return { service: new TenantContextService(memberships as unknown as MembershipRepository), memberships };
}

describe('TenantContextService password gate', () => {
  it('refuses every tenant call until the password has been checked', async () => {
    const { service: subject } = service(0);
    await expect(subject.resolve(token())).rejects.toBeInstanceOf(ForbiddenException);
    await expect(subject.resolve(token())).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'PASSWORD_CHANGE_REQUIRED' }),
    });
  });

  it('lets a compliant account through and resolves its tenant', async () => {
    const { service: subject } = service(1);
    await expect(subject.resolve(token())).resolves.toEqual({ tenantId: TENANT, role: 'tenant_admin' });
  });
});
