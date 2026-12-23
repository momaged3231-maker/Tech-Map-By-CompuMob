import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { MembershipAdminRepository } from '../infrastructure/membership-admin.repository';
import { parsePageQuery } from '../../../common/pagination';
import { MEMBER_SORTS } from '../infrastructure/membership-admin.repository';
import { MembershipService } from './membership.service';
import type { MailPort } from '../../../mail/mail.port';

const owner: RequestContext = {
  userId: 'user-owner',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'tenant_owner',
  requestId: 'req-1',
};

const admin: RequestContext = { ...owner, userId: 'user-admin', role: 'tenant_admin' };

const member = {
  id: 'membership-1',
  userId: 'user-2',
  email: 'other@x.test',
  role: 'viewer',
  status: 'active' as const,
  createdAt: '2026-12-23T00:00:00.000Z',
};

function harness(options: { mailThrows?: boolean } = {}) {
  const client = {} as PoolClient;
  const auditCalls: { event: AuditEvent; client: PoolClient }[] = [];
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (c: PoolClient) => Promise<unknown>) => work(client),
    withUserContext: async (_user: unknown, work: (c: PoolClient) => Promise<unknown>) => work(client),
  } as unknown as UnitOfWork;
  const audit: AuditPort = {
    record: async (receivedClient, event) => {
      auditCalls.push({ event, client: receivedClient });
    },
  };
  const repository = {
    listMembers: jest.fn(async () => ({
      data: [member],
      page: { limit: 25, total: 1, nextCursor: null },
    })),
    listInvitations: jest.fn(async () => ({
      data: [],
      page: { limit: 25, total: 0, nextCursor: null },
    })),
    findMember: jest.fn(async () => member),
    findUserIdByEmail: jest.fn(async () => 'user-2'),
    insertMember: jest.fn(async () => member),
    updateMember: jest.fn(async () => member),
    countOtherActiveOwners: jest.fn(async () => 1),
    insertInvitation: jest.fn(async () => ({
      id: 'invitation-1',
      email: 'new@x.test',
      role: 'viewer',
      status: 'pending' as const,
      createdAt: '2026-12-23T00:00:00.000Z',
    })),
    revokeInvitation: jest.fn(async () => true),
    acceptInvitations: jest.fn(async () => 1),
  };
  const sent: { to: string; subject: string; text: string }[] = [];
  const mail: MailPort = {
    transport: 'log',
    send: async (message) => {
      if (options.mailThrows) throw new Error('smtp down');
      sent.push(message);
    },
  };
  const service = new MembershipService(unitOfWork, audit, mail, repository as unknown as MembershipAdminRepository);
  return { service, auditCalls, client, repository, sent };
}

describe('MembershipService (unit)', () => {
  it('refuses a viewer entirely', async () => {
    const { service } = harness();
    await expect(service.list({ ...owner, role: 'viewer' }, { page: parsePageQuery({}, MEMBER_SORTS) })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.invite({ ...owner, role: 'engineer' }, { email: 'a@b.test', role: 'viewer' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('adds an existing user directly and audits it', async () => {
    const { service, auditCalls } = harness();
    const result = await service.invite(owner, { email: 'other@x.test', role: 'engineer' });
    expect(result.member?.id).toBe('membership-1');
    expect(result.invitation).toBeNull();
    expect(auditCalls[0]?.event).toMatchObject({ action: 'membership.added', targetType: 'membership' });
  });

  it('invites an unknown email instead of inventing a user', async () => {
    const { service, repository, auditCalls } = harness();
    repository.findUserIdByEmail.mockResolvedValueOnce(null as never);
    const result = await service.invite(owner, { email: 'new@x.test', role: 'viewer' });
    expect(result.member).toBeNull();
    expect(result.invitation?.email).toBe('new@x.test');
    expect(auditCalls[0]?.event).toMatchObject({ action: 'membership.invited', targetType: 'invitation' });
  });

  it('does not let an admin grant the owner role', async () => {
    const { service, repository } = harness();
    await expect(service.invite(admin, { email: 'x@y.test', role: 'tenant_owner' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(repository.insertMember).not.toHaveBeenCalled();
  });

  it('refuses a self role change', async () => {
    const { service, repository } = harness();
    repository.findMember.mockResolvedValueOnce({ ...member, userId: owner.userId } as never);
    await expect(service.changeRole(owner, 'membership-1', 'tenant_admin')).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses to demote the last active owner', async () => {
    const { service, repository } = harness();
    repository.findMember.mockResolvedValueOnce({ ...member, role: 'tenant_owner' } as never);
    repository.countOtherActiveOwners.mockResolvedValueOnce(0 as never);
    await expect(service.changeRole(owner, 'membership-1', 'tenant_admin')).rejects.toBeInstanceOf(ConflictException);
    expect(repository.updateMember).not.toHaveBeenCalled();
  });

  it('refuses to suspend the last active owner', async () => {
    const { service, repository } = harness();
    repository.findMember.mockResolvedValueOnce({ ...member, role: 'tenant_owner' } as never);
    repository.countOtherActiveOwners.mockResolvedValueOnce(0 as never);
    await expect(service.setStatus(owner, 'membership-1', 'suspended')).rejects.toBeInstanceOf(ConflictException);
  });

  it('suspends a member and audits it', async () => {
    const { service, auditCalls } = harness();
    await service.setStatus(owner, 'membership-1', 'suspended');
    expect(auditCalls[0]?.event).toMatchObject({ action: 'membership.suspended', targetId: 'membership-1' });
  });

  it('rejects a status the product does not have', async () => {
    const { service } = harness();
    await expect(service.setStatus(owner, 'membership-1', 'removed')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('needs an email claim to accept an invitation', async () => {
    const { service } = harness();
    await expect(service.acceptInvitations({ userId: 'user-9' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts with the verified email and reports the count', async () => {
    const { service } = harness();
    await expect(service.acceptInvitations({ userId: 'user-9', email: 'new@x.test' })).resolves.toBe(1);
  });

  it('returns 404 for a membership outside the tenant', async () => {
    const { service, repository } = harness();
    repository.findMember.mockResolvedValueOnce(null as never);
    await expect(service.changeRole(owner, 'missing', 'viewer')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('emails the invitation and reports how it went', async () => {
    const { service, sent, repository } = harness();
    repository.findUserIdByEmail.mockResolvedValueOnce(null as never);
    const result = await service.invite(owner, { email: 'new@x.test', role: 'viewer' });
    expect(result.invitation?.email).toBe('new@x.test');
    expect(result.mail).toBe('logged');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe('new@x.test');
    expect(sent[0]?.text).toContain('/members');
  });

  it('does not email when the person is already a member', async () => {
    const { service, sent } = harness();
    const result = await service.invite(owner, { email: 'member@x.test', role: 'viewer' });
    expect(result.member).not.toBeNull();
    expect(result.mail).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('keeps the invitation when the mail server fails, and says so', async () => {
    const { service, sent, repository } = harness({ mailThrows: true });
    repository.findUserIdByEmail.mockResolvedValueOnce(null as never);
    const result = await service.invite(owner, { email: 'new@x.test', role: 'viewer' });
    expect(result.invitation).not.toBeNull();
    expect(result.mail).toBe('failed');
    expect(sent).toHaveLength(0);
  });
});
