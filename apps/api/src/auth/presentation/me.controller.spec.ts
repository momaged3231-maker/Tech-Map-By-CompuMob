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
  const memberships = {
    listForUser: jest.fn(async () => [
      { tenantId: 'tenant-1', role: 'tenant_owner', status: 'active' },
      { tenantId: 'tenant-2', role: 'viewer', status: 'invited' },
    ]),
    getProfile: jest.fn(async () => profile),
    setDisplayName,
  } as unknown as MembershipRepository;
  return { controller: new MeController(memberships), setDisplayName };
}

describe('MeController (unit)', () => {
  it('reports the stored display name alongside the address', async () => {
    const { controller } = harness({ email: 'mo@x.test', displayName: 'Mo Maged' });

    const response = await controller.me(
      request({ sub: 'user-1', email: 'mo@x.test', aal: 'aal1' }),
    );

    expect(response.data.displayName).toBe('Mo Maged');
    expect(response.data.email).toBe('mo@x.test');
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

    expect(setDisplayName).toHaveBeenCalledWith('user-1', 'Mo Maged');
    expect(response.data.displayName).toBe('Mo Maged');
  });

  it('treats whitespace as a request to clear the name', async () => {
    const { controller, setDisplayName } = harness({ email: null, displayName: 'Mo Maged' });

    const response = await controller.updateProfile(request({ sub: 'user-1', aal: 'aal1' }), {
      displayName: '   ',
    });

    expect(setDisplayName).toHaveBeenCalledWith('user-1', null);
    expect(response.data.displayName).toBeNull();
  });
});
