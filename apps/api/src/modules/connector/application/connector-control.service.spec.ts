import { BadRequestException, ForbiddenException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import type { ConnectorContext } from '../auth/connector-auth.guard';
import type { CommandRow, ReleaseRow } from '../infrastructure/connector-control.repository';
import { canonicalCommand, signatureMatches } from './connector-signing';
import { ConnectorControlService, MAX_REPORT_BYTES } from './connector-control.service';

const owner: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'tenant_owner',
  requestId: 'req-1',
};

const technician: RequestContext = { ...owner, role: 'technician' };
const connector: ConnectorContext = { tenantId: 'tenant-1', siteId: 'site-1', tokenId: 'token-1' };

const release: ReleaseRow = {
  id: 'release-1',
  version: '1.2.0',
  download_url: 'https://github.com/example/releases/download/v1.2.0/TechMap.Connector.msi',
  sha256: 'a'.repeat(64),
  notes: null,
  published_by: 'user-1',
  published_at: new Date('2026-12-31T00:00:00.000Z'),
};

function commandRow(overrides: Partial<CommandRow> = {}): CommandRow {
  return {
    id: 'command-1',
    tenant_id: 'tenant-1',
    site_id: 'site-1',
    token_id: 'token-1',
    kind: 'scan',
    payload: '{}',
    status: 'queued',
    created_by: 'user-1',
    created_at: new Date('2026-12-31T00:00:00.000Z'),
    expires_at: new Date('2026-12-31T06:00:00.000Z'),
    delivered_at: null,
    finished_at: null,
    result_code: null,
    result_message: null,
    attempts: 0,
    ...overrides,
  };
}

function harness(options: { token?: boolean; release?: ReleaseRow | null; queued?: CommandRow | null } = {}) {
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (client: PoolClient) => Promise<unknown>) =>
      work({} as PoolClient),
  } as unknown as UnitOfWork;

  const audit = { record: async () => undefined } as unknown as AuditPort;

  let stored: { value: string; sealed: boolean } | null = null;
  const repository = {
    siteTokens: async () =>
      options.token === false
        ? []
        : [
            {
              id: 'token-1',
              machine_name: 'TILL-PC',
              agent_version: '1.1.6',
              created_at: new Date('2026-12-20T00:00:00.000Z'),
              last_seen_at: new Date('2026-12-31T00:00:00.000Z'),
              expires_at: new Date('2027-03-20T00:00:00.000Z'),
              revoked_at: null,
            },
          ],
    insertCommand: async (_client: PoolClient, input: { payload: string; kind: CommandRow['kind'] }) =>
      commandRow({ kind: input.kind, payload: input.payload }),
    listCommands: async () => [commandRow()],
    expireCommands: async () => 0,
    readSigningKey: async () => stored,
    claimSigningKey: async (_client: PoolClient, input: { value: string; sealed: boolean }) => {
      stored = { value: input.value, sealed: input.sealed };
      return true;
    },
    nextQueued: async () => options.queued ?? null,
    finishCommand: async (_client: PoolClient, _tenant: string, id: string) =>
      id === 'command-1' ? commandRow({ status: 'succeeded', finished_at: new Date() }) : null,
    commandById: async (_client: PoolClient, _tenant: string, id: string) =>
      id === 'command-1' ? commandRow() : null,
    insertReport: async (_client: PoolClient, input: { byteSize: number }) => ({
      id: 'report-1',
      byte_size: input.byteSize,
    }),
    listReports: async () => [],
    readReport: async () => null,
    insertRelease: async (_client: PoolClient, input: { version: string }) => ({ ...release, version: input.version }),
    listReleases: async () => [release],
    findRelease: async () => options.release ?? null,
    latestRelease: async () => options.release ?? null,
  };

  const service = new ConnectorControlService(
    unitOfWork,
    repository as never,
    audit,
  );
  return { service };
}

describe('ConnectorControlService', () => {
  it('refuses a technician: commanding a connector is an owner or an admin', async () => {
    const { service } = harness();
    await expect(service.queueCommand(technician, 'site-1', { kind: 'scan' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('refuses to queue for a site with no enrolled connector, and says why', async () => {
    const { service } = harness({ token: false });
    await expect(service.queueCommand(owner, 'site-1', { kind: 'scan' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('signs the payload of an update with the version, the link and the checksum', async () => {
    const { service } = harness({ release });
    const view = await service.queueCommand(owner, 'site-1', { kind: 'update', version: '1.2.0' });
    expect(view.kind).toBe('update');
    expect(view.payload).toMatchObject({ version: '1.2.0', sha256: 'a'.repeat(64) });
    expect(String(view.payload.url)).toContain('TechMap.Connector.msi');
  });

  it('refuses an update when no build has been published', async () => {
    const { service } = harness({ release: null });
    await expect(service.queueCommand(owner, 'site-1', { kind: 'update' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('hands the key over once, and the signature covers the exact bytes the agent receives', async () => {
    const { service } = harness({ queued: commandRow({ kind: 'report' }) });

    const first = await service.nextCommand(connector);
    expect(first.command).not.toBeNull();
    expect(typeof first.signingKey).toBe('string');

    const key = Buffer.from(first.signingKey ?? '', 'base64');
    const signed = canonicalCommand({
      id: first.command?.id ?? '',
      kind: first.command?.kind ?? '',
      expiresAt: first.command?.expiresAt ?? '',
      payload: first.command?.payload ?? '',
    });
    expect(signatureMatches(key, signed, first.command?.signature ?? '')).toBe(true);

    // One character of the payload moved is a different order.
    expect(
      signatureMatches(
        key,
        canonicalCommand({
          id: first.command?.id ?? '',
          kind: first.command?.kind ?? '',
          expiresAt: first.command?.expiresAt ?? '',
          payload: `${first.command?.payload ?? ''} `,
        }),
        first.command?.signature ?? '',
      ),
    ).toBe(false);

    // The second poll does not hand the key over again: it is stored on the machine by then.
    const second = await service.nextCommand(connector);
    expect(second.signingKey).toBeNull();
  });

  it('answers "nothing" rather than failing when the queue is empty', async () => {
    const { service } = harness({ queued: null });
    const answer = await service.nextCommand(connector);
    expect(answer.command).toBeNull();
  });

  it('refuses a result for a command that is not this tenant’s', async () => {
    const { service } = harness();
    await expect(
      service.recordResult(connector, '00000000-0000-4000-8000-000000000000', { status: 'succeeded' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses a diagnostic bundle over the size cap instead of storing half of it', async () => {
    const { service } = harness();
    const huge = { log: 'x'.repeat(MAX_REPORT_BYTES + 10) };
    await expect(
      service.uploadReport(connector, { agentVersion: '1.2.0', payload: huge }),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('refuses a release whose link is not https, or whose checksum is not a sha256', async () => {
    const { service } = harness();
    await expect(
      service.publishRelease(owner, { version: '1.2.0', downloadUrl: 'http://example.test/a.msi', sha256: 'a'.repeat(64) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.publishRelease(owner, { version: '1.2.0', downloadUrl: 'https://example.test/a.msi', sha256: 'nope' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('ConnectorControlService device orders', () => {
  it('queues a rename carrying only the MAC and the new name', async () => {
    const { service } = harness();
    const queued = await service.queueCommand(owner, 'site-1', {
      kind: 'device_rename',
      deviceKey: 'router-1',
      mac: 'AA:BB:CC:DD:EE:01',
      name: 'Cashier PC',
    });

    expect(queued.payload).toEqual({
      deviceKey: 'router-1',
      mac: 'AA:BB:CC:DD:EE:01',
      name: 'Cashier PC',
    });
  });

  it('refuses a rename with no MAC before anything is queued', async () => {
    const { service } = harness();
    await expect(
      service.queueCommand(owner, 'site-1', { kind: 'device_rename', deviceKey: 'router-1', name: 'x' }),
    ).rejects.toMatchObject({ response: { code: 'DEVICE_RENAME_INCOMPLETE' } });
  });

  it('queues a Wi-Fi change with the new name and key, and never with router credentials', async () => {
    const { service } = harness();
    const queued = await service.queueCommand(owner, 'site-1', {
      kind: 'device_wifi',
      deviceKey: 'router-1',
      ssid: 'CompuMob Guest',
      wifiPassword: 'new-wifi-secret',
      wirelessInterface: 'wlan1',
    });

    const payload = queued.payload;
    expect(payload).toEqual({
      deviceKey: 'router-1',
      ssid: 'CompuMob Guest',
      password: 'new-wifi-secret',
      interface: 'wlan1',
    });
    // An order says what to change. How to get into the router stays on the connector.
    expect(Object.keys(payload).sort()).toEqual(['deviceKey', 'interface', 'password', 'ssid']);
  });

  it('refuses a Wi-Fi change with nothing to change, and one with a key the router would reject', async () => {
    const { service } = harness();
    await expect(
      service.queueCommand(owner, 'site-1', { kind: 'device_wifi', deviceKey: 'router-1' }),
    ).rejects.toMatchObject({ response: { code: 'DEVICE_WIFI_EMPTY' } });
    await expect(
      service.queueCommand(owner, 'site-1', { kind: 'device_wifi', deviceKey: 'router-1', wifiPassword: 'short' }),
    ).rejects.toMatchObject({ response: { code: 'DEVICE_WIFI_PASSWORD_SHORT' } });
  });

  it('refuses a device order that does not say which router', async () => {
    const { service } = harness();
    await expect(
      service.queueCommand(owner, 'site-1', { kind: 'device_rename', mac: 'AA:BB:CC:DD:EE:01', name: 'x' }),
    ).rejects.toMatchObject({ response: { code: 'DEVICE_KEY_REQUIRED' } });
  });
});
