import { BadRequestException } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth.guard';
import type { MembershipRepository } from '../membership.repository';
import { MeController } from './me.controller';

function request(auth: { sub: string; email?: string; aal: 'aal1' | 'aal2' }): AuthenticatedRequest {
  return {
    auth,
    requestId: 'req-1',
    headers: {},
  } as unknown as AuthenticatedRequest & Request;
}

function harness(profile: { email: string | null; displayName: string | null } | null) {
  const setDisplayName = jest.fn(async () => undefined);
  // The first visit creates the row, so ensureProfile is what a caller with an address gets.
  const ensureProfile = jest.fn(async () => profile ?? { email: 'mo@x.test', displayName: null });
  const memberships = {
    listForUser: jest.fn(async () => [
      { tenantId: 'tenant-1', role: 'tenant_owner', status: 'active' },
      { tenantId: 'tenant-2', role: 'viewer', status: 'invited' },
    ]),
    getProfile: jest.fn(async () => profile),
    ensureProfile,
    setDisplayName,
    passwordPolicyVersion: jest.fn(async () => 1),
    recordPasswordPolicy: jest.fn(async () => undefined),
    // Off unless the person turns it on, which is the whole point of ADR-0035.
    secondFactorEnabled: jest.fn(async () => false),
    setSecondFactorEnabled: jest.fn(async () => undefined),
  } as unknown as MembershipRepository;
  return { controller: new MeController(memberships), setDisplayName, ensureProfile };
}

describe('MeController (unit)', () => {
  it('reports the second factor as off, and asks for no step-up, for an owner who never turned it on', async () => {
    const { controller } = harness({ email: 'mo@x.test', displayName: 'Mo Maged' });

    const response = await controller.me(request({ sub: 'user-1', email: 'mo@x.test', aal: 'aal1' }));

    // The role is tenant_owner, which used to demand aal2. The setting decides now.
    expect(response.data.memberships?.[0]?.role).toBe('tenant_owner');
    expect(response.data.mfaRequired).toBe(false);
    expect(response.data.secondFactor).toEqual({ enabled: false });
  });

  it('reports the stored display name alongside the address', async () => {
    const { controller } = harness({ email: 'mo@x.test', displayName: 'Mo Maged' });

    const response = await controller.me(
      request({ sub: 'user-1', email: 'mo@x.test', aal: 'aal1' }),
    );

    expect(response.data.displayName).toBe('Mo Maged');
    expect(response.data.email).toBe('mo@x.test');
  });

  it('creates the profile row on the first visit, so a fresh account can set a name', async () => {
    const { controller, ensureProfile } = harness({ email: 'new@x.test', displayName: null });

    const response = await controller.me(request({ sub: 'user-1', email: 'new@x.test', aal: 'aal1' }));

    expect(ensureProfile).toHaveBeenCalledWith('user-1', 'new@x.test');
    expect(response.data.displayName).toBeNull();
  });

  it('passes the address on a write, so a missing row can be created with it', async () => {
    const { controller, setDisplayName } = harness(null);

    await controller.updateProfile(request({ sub: 'user-1', email: 'new@x.test', aal: 'aal1' }), {
      displayName: 'Mo Maged',
    });

    expect(setDisplayName).toHaveBeenCalledWith('user-1', 'new@x.test', 'Mo Maged');
  });

  it('reports a null display name when none is set, rather than the address', async () => {
    const { controller } = harness(null);

    const response = await controller.me(request({ sub: 'user-1', aal: 'aal1' }));

    expect(response.data.displayName).toBeNull();
  });

  it('trims a submitted name before storing it', async () => {
    const { controller, setDisplayName } = harness({ email: null, displayName: null });

    const response = await controller.updateProfile(request({ sub: 'user-1', aal: 'aal1' }), {
      displayName: '  Mo Maged  ',
    });

    expect(setDisplayName).toHaveBeenCalledWith('user-1', null, 'Mo Maged');
    expect(response.data.displayName).toBe('Mo Maged');
  });

  it('treats whitespace as a request to clear the name', async () => {
    const { controller, setDisplayName } = harness({ email: null, displayName: 'Mo Maged' });

    const response = await controller.updateProfile(request({ sub: 'user-1', aal: 'aal1' }), {
      displayName: '   ',
    });

    expect(setDisplayName).toHaveBeenCalledWith('user-1', null, null);
    expect(response.data.displayName).toBeNull();
  });
});

describe('MeController password policy', () => {
  it('tells the client whether the account has satisfied the policy', async () => {
    const { controller } = harness({ email: 'mo@x.test', displayName: 'Mo Maged' });
    const response = await controller.me(request({ sub: 'user-1', email: 'mo@x.test', aal: 'aal2' }));
    expect(response.data.passwordPolicy).toEqual({ current: true, version: 1 });
  });

  it('records the version the app reports, and refuses one it does not know', async () => {
    const { controller } = harness({ email: 'mo@x.test', displayName: null });
    const recorded = await controller.recordPasswordPolicy(request({ sub: 'user-1', aal: 'aal2' }), { version: 1 });
    expect(recorded.data).toEqual({ current: true, version: 1 });
    await expect(
      controller.recordPasswordPolicy(request({ sub: 'user-1', aal: 'aal2' }), { version: 99 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
