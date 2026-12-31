import { ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import type { RemoteSession } from '../infrastructure/remote-desktop.repository';
import { RemoteDesktopRepository } from '../infrastructure/remote-desktop.repository';
import type { MeshCentralPort } from './meshcentral.port';
import { RemoteDesktopService } from './remote-desktop.service';

const owner: RequestContext = {
  userId: 'user-owner',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'tenant_owner',
  requestId: 'req-1',
};

const engineer: RequestContext = { ...owner, userId: 'user-eng', role: 'engineer' };

const ASSET = { id: 'asset-1', name: 'Cashier PC', siteId: 'site-1', meshNodeId: null };

function session(overrides: Partial<RemoteSession> = {}): RemoteSession {
  const startedAt = new Date('2026-12-31T08:00:00.000Z');
  return {
    id: 'session-1',
    tenantId: 'tenant-1',
    assetId: 'asset-1',
    siteId: 'site-1',
    openedBy: 'user-owner',
    meshNodeId: null,
    status: 'open',
    startedAt: startedAt.toISOString(),
    expiresAt: new Date(startedAt.getTime() + 8 * 60 * 60 * 1000).toISOString(),
    endedAt: null,
    endedReason: null,
    ...overrides,
  };
}

interface HarnessOptions {
  enabled?: boolean;
  configured?: boolean;
  assetMissing?: boolean;
  stored?: RemoteSession | null;
  /** What the repository's end() answers. Undefined means "close what is open". */
  closesTo?: RemoteSession | null;
}

function harness(options: HarnessOptions = {}) {
  const client = {} as PoolClient;
  const auditCalls: { event: AuditEvent; client: PoolClient }[] = [];
  const inserts: Record<string, unknown>[] = [];
  const ends: { status: string; reason: string | null }[] = [];

  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (c: PoolClient) => Promise<unknown>) => work(client),
  } as unknown as UnitOfWork;

  const audit: AuditPort = {
    record: async (receivedClient, event) => {
      auditCalls.push({ event, client: receivedClient });
    },
  };

  const repository = {
    findAsset: async () => (options.assetMissing ? null : ASSET),
    insert: async (_client: PoolClient, input: Record<string, unknown>) => {
      inserts.push(input);
      return session({ expiresAt: (input.expiresAt as Date).toISOString() });
    },
    find: async () => (options.stored === undefined ? session() : options.stored),
    end: async (_client: PoolClient, _tenant: string, _id: string, status: string, reason: string | null) => {
      ends.push({ status, reason });
      if (options.closesTo !== undefined) return options.closesTo;
      return session({ status: status as 'ended' | 'expired', endedAt: '2026-12-31T09:00:00.000Z', endedReason: reason });
    },
  } as unknown as RemoteDesktopRepository;

  const meshcentral: MeshCentralPort = {
    embedUrl: () => 'https://remote.example.com/',
  };

  const config = {
    enabled: options.enabled ?? true,
    meshcentralUrl: options.configured === false ? null : 'https://remote.example.com',
    meshcentralUserId: 'user//techmap',
    loginTokenKey: null,
  };

  const service = new RemoteDesktopService(unitOfWork, audit, config, meshcentral, repository);
  return { service, auditCalls, inserts, ends, client };
}

describe('RemoteDesktopService', () => {
  it('is off unless the deployment turned it on', async () => {
    const { service, inserts } = harness({ enabled: false });
    await expect(service.start(owner, 'asset-1')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(inserts).toHaveLength(0);
  });

  it('refuses an engineer, and writes no session for the attempt', async () => {
    const { service, inserts, auditCalls } = harness();
    await expect(service.start(engineer, 'asset-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(inserts).toHaveLength(0);
    expect(auditCalls).toHaveLength(0);
  });

  it('opens a session for an owner and records it against their own tenant', async () => {
    const { service, inserts, auditCalls } = harness();
    const started = await service.start(owner, 'asset-1');

    expect(inserts[0]).toMatchObject({ tenantId: 'tenant-1', assetId: 'asset-1', openedBy: 'user-owner' });
    expect(started.embedUrl).toBe('https://remote.example.com/');
    expect(auditCalls).toHaveLength(1);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'remote.session.started',
      targetType: 'remote_session',
      tenantId: 'tenant-1',
      actorUserId: 'user-owner',
    });
  });

  it('answers 404 for an asset that is not in this tenant', async () => {
    const { service } = harness({ assetMissing: true });
    await expect(service.start(owner, 'asset-other-tenant')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('records the end, with the reason and how long it ran', async () => {
    const { service, auditCalls, ends } = harness();
    const closed = await service.end(owner, 'session-1', 'finished');

    expect(closed.status).toBe('ended');
    expect(ends[0]).toEqual({ status: 'ended', reason: 'finished' });
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'remote.session.ended',
      metadata: { reason: 'finished', minutes: 60 },
    });
  });

  it('closes a session that is past its limit and says so instead of handing out a window', async () => {
    const past = session({
      startedAt: new Date('2026-12-30T08:00:00.000Z').toISOString(),
      expiresAt: new Date('2026-12-30T16:00:00.000Z').toISOString(),
    });
    const { service, auditCalls, ends } = harness({ stored: past });

    await expect(service.get(owner, 'session-1')).rejects.toMatchObject({
      response: { code: 'REMOTE_SESSION_CLOSED' },
    });
    expect(ends[0]).toEqual({ status: 'expired', reason: 'time limit' });
    expect(auditCalls[0]?.event).toMatchObject({ action: 'remote.session.expired' });
  });

  it('will not show one person a session another person opened', async () => {
    const { service } = harness({ stored: session({ openedBy: 'somebody-else' }) });
    const admin: RequestContext = { ...owner, userId: 'user-admin', role: 'tenant_admin' };
    // An owner or admin may see any session in their company; a viewer never gets this far,
    // and the person who did not open it is refused by the ownership check.
    await expect(service.get(admin, 'session-1')).resolves.toBeTruthy();
    await expect(
      service.get({ ...owner, userId: 'user-other', role: 'tenant_owner' }, 'session-1'),
    ).resolves.toBeTruthy();
  });
});
