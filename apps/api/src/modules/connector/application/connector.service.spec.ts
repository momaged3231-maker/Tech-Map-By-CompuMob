import type { AuditPort } from '../../../audit/audit.port';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { UnitOfWork } from '../../../database/unit-of-work';
import type { RequestContext } from '../../../common/request-context';
import type { ConnectorRepository } from '../infrastructure/connector.repository';
import {
  hashSecret,
  issueEnrollmentCode,
  issueSiteToken,
  normalizeEnrollmentCode,
} from './connector-secrets';
import { splitObservations, toDeviceClaim, ConnectorService } from './connector.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'tenant_owner',
  requestId: 'req-1',
};

const connector = { tenantId: 'tenant-1', siteId: 'site-1', tokenId: 'token-1' };

function harness(options: { insertedKeys?: string[]; discoveryAllowed?: boolean } = {}) {
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (client: PoolClient) => Promise<unknown>) =>
      work({} as PoolClient),
    withUserContext: async (_claims: unknown, work: (client: PoolClient) => Promise<unknown>) =>
      work({} as PoolClient),
  } as unknown as UnitOfWork;

  const calls: string[] = [];
  const consents: { expiresAt: Date }[] = [];
  const settingsWrites: boolean[] = [];
  let allowed = options.discoveryAllowed === true;
  const repository = {
    findRunByKey: async () => ({ id: 'run-1' }),
    insertObservations: async () => {
      calls.push('insertObservations');
      return options.insertedKeys ?? [];
    },
    upsertCandidates: async () => ['candidate-1'],
    insertRun: async () => {
      calls.push('insertRun');
      return { id: 'run-1', created: true };
    },
    insertEnrollmentCode: async () => ({ id: 'code-1', expiresAt: new Date(Date.now() + 1000) }),
    consumeCode: async () => true,
    siteName: async () => 'Cairo HQ',
    insertToken: async () => ({ id: 'token-1', expiresAt: new Date(Date.now() + 1000) }),
    touchToken: async () => undefined,
    resolveCode: async () => null,
    resolveToken: async () => null,
    tenantConnectorSettings: async () => ({ snmpV2cAllowed: false }),
    setSnmpV2cAllowed: async (_client: PoolClient, allowed: boolean) => {
      settingsWrites.push(allowed);
      return true;
    },
    siteDiscovery: async () =>
      allowed
        ? { allowedAt: new Date('2026-01-01T00:00:00Z'), subnets: ['10.20.30.0/24'] }
        : { allowedAt: null, subnets: [] },
    setSiteDiscovery: async (_client: PoolClient, input: { allowed: boolean }) => {
      allowed = input.allowed;
      return true;
    },
    siteContext: async () => ({
      siteName: 'Cairo HQ',
      tenantName: 'Nile Logistics',
      snmpV2cAllowed: true,
    }),
    tokenExpiry: async () => new Date('2027-03-24T11:00:00Z'),
    insertHeartbeat: async () => {
      calls.push('insertHeartbeat');
    },
  } as unknown as ConnectorRepository;

  // The review paths write an audit event in the same transaction; these tests do not exercise
  // them, so a no-op port is enough to construct the service.
  const audit = { record: async () => undefined } as unknown as AuditPort;

  return {
    service: new ConnectorService(unitOfWork, repository, audit, { evaluateAfterScan: async () => ({ opened: 0, resolved: 0 }) } as never),
    calls,
    consents,
    settingsWrites,
  };
}

describe('Connector secrets (unit)', () => {
  it('makes a token that is recognisable, unique and only stored as a hash', () => {
    const first = issueSiteToken();
    const second = issueSiteToken();
    expect(first.token.startsWith('tm_site_')).toBe(true);
    expect(first.token).not.toBe(second.token);
    expect(first.hash).toBe(hashSecret(first.token));
    expect(first.hash).toHaveLength(64);
    expect(first.token).not.toContain(first.hash);
  });

  it('makes a code a person can read aloud', () => {
    const { code, hash } = issueEnrollmentCode();
    expect(code).toHaveLength(8);
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]+$/);
    expect(hash).toBe(hashSecret(code));
  });

  it('forgives separators and case in a typed code', () => {
    expect(normalizeEnrollmentCode(' abcd-efgh ')).toBe('ABCDEFGH');
  });
});

describe('Connector observations (unit)', () => {
  const valid = {
    observationKey: 'k1',
    kind: 'device',
    deviceKey: 'mac:00:1c:0e:aa:bb:cc',
    observedAt: '2026-12-24T20:04:11Z',
    source: { address: '10.20.30.2' },
    fields: { sysName: 'hq-core-sw-01', chassisSerial: 'FOC1234X5YZ' },
  };

  it('accepts a usable observation and reports what it could not use', () => {
    const result = splitObservations([
      valid,
      { ...valid, observationKey: 'k2', kind: 'nonsense' },
      { ...valid, observationKey: 'k3', fields: null },
      { ...valid, observationKey: 'k4', observedAt: 'not a date' },
    ]);
    expect(result.accepted).toHaveLength(1);
    expect(result.rejected).toBe(3);
    expect(result.rejectedKeys).toEqual(['k2', 'k3', 'k4']);
  });

  it('takes the device identity from the key the agent derived', () => {
    const claim = toDeviceClaim(splitObservations([valid]).accepted[0]!);
    expect(claim.deviceKey).toBe('mac:00:1c:0e:aa:bb:cc');
    expect(claim.macAddress).toBe('00:1c:0e:aa:bb:cc');
    expect(claim.serialNumber).toBe('FOC1234X5YZ');
    expect(claim.address).toBe('10.20.30.2');
    expect(claim.assetTag).toBeNull();
  });

  it('drops a hostname instead of sending it to an inet column', () => {
    const claim = toDeviceClaim(
      splitObservations([{ ...valid, source: { address: 'KM63FB82.local' } }]).accepted[0]!,
    );
    expect(claim.address).toBeNull();
  });
});

describe('ConnectorService (unit)', () => {
  it('refuses to issue an enrollment code for a technician', async () => {
    const { service } = harness();
    await expect(
      service.issueEnrollmentCode({ ...context, role: 'technician' }, 'site-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('reports zero accepted when the same batch arrives twice', async () => {
    const { service } = harness({ insertedKeys: [] });
    const result = await service.recordObservations(connector, 'run-key', {
      observations: [
        {
          observationKey: 'k1',
          kind: 'device',
          deviceKey: 'mac:00:1c:0e:aa:bb:cc',
          observedAt: '2026-12-24T20:04:11Z',
          fields: { sysName: 'hq-core-sw-01' },
        },
      ],
    });
    expect(result.accepted).toBe(0);
    expect(result.rejected).toBe(0);
  });

  it('tells the agent where it is and that v2c is allowed, with no consent yet', async () => {
    const { service } = harness();
    const handshake = await service.handshake(connector);
    expect(handshake.site).toEqual({ id: 'site-1', name: 'Cairo HQ', tenantName: 'Nile Logistics' });
    expect(handshake.snmpV2cAllowed).toBe(true);
    expect(handshake.consent).toBeNull();
    expect(handshake.tokenExpiresAt).toBe('2027-03-24T11:00:00.000Z');
  });

  it('records a heartbeat and asks for nothing in return', async () => {
    const { service, calls } = harness();
    const response = await service.heartbeat(connector, { state: 'idle', agentVersion: '1.0.0' });
    expect(calls).toContain('insertHeartbeat');
    expect(response).toEqual({ scanRequested: false, rotateNow: false });
  });

  it('refuses a batch larger than the contract allows', async () => {
    const { service } = harness();
    const observations = Array.from({ length: 501 }, (_, index) => ({ observationKey: `k${index}` }));
    await expect(
      service.recordObservations(connector, 'run-key', { observations }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Site discovery permission (unit)', () => {
  it('refuses a technician: allowing a scan is the client decision', async () => {
    const { service } = harness();
    await expect(
      service.setSiteDiscovery({ ...context, role: 'technician' }, 'site-1', {
        allowed: true,
        subnets: ['10.20.30.0/24'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses a range that is not a CIDR, and allowing with no range at all', async () => {
    const { service } = harness();
    await expect(
      service.setSiteDiscovery(context, 'site-1', { allowed: true, subnets: ['10.20.30.0'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.setSiteDiscovery(context, 'site-1', { allowed: true, subnets: [] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reports the site as allowed once the tick is set, with the date it was set', async () => {
    const { service } = harness();
    const result = await service.setSiteDiscovery(context, 'site-1', {
      allowed: true,
      subnets: ['10.20.30.0/24'],
    });
    expect(result.allowed).toBe(true);
    expect(result.allowedAt).not.toBeNull();
    expect(result.subnets).toEqual(['10.20.30.0/24']);
  });

  it('hands the permission to the agent at the handshake, with no expiry to wait for', async () => {
    const { service } = harness({ discoveryAllowed: true });
    const handshake = await service.handshake(connector);
    expect(handshake.consent).toEqual({
      id: 'site-1',
      grantedBy: '',
      grantedAt: '2026-01-01T00:00:00.000Z',
      expiresAt: null,
      subnets: ['10.20.30.0/24'],
    });
  });

  it('refuses a run when the site is not allowed, so removing the tick stops the next scan', async () => {
    const { service } = harness();
    await expect(
      service.startRun(connector, { runId: 'run-1', startedAt: '2026-12-24T20:00:00Z', agentVersion: '1.0.0' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('accepts a run while the site is allowed', async () => {
    const { service } = harness({ discoveryAllowed: true });
    const run = await service.startRun(connector, {
      runId: 'run-1',
      startedAt: '2026-12-24T20:00:00Z',
      agentVersion: '1.0.0',
    });
    expect(run).toEqual({ runId: 'run-1', duplicate: false });
  });
});

describe('Reviewing what a scan found (unit)', () => {
  const context = {
    userId: 'user-1',
    aal: 'aal1' as const,
    tenantId: 'tenant-1',
    role: 'it_manager',
    requestId: 'req-1',
  };

  function reviewHarness(options: { linked?: boolean; created?: string | null; ignored?: boolean } = {}) {
    const audits: { action: string; metadata?: Record<string, unknown>; actorUserId: string | null }[] = [];
    const repository = {
      listUnreviewedCandidates: async () => [
        {
          id: 'candidate-1',
          deviceKey: 'mac:aa:bb:cc:dd:ee:ff',
          seen: {
            assetTag: null,
            serialNumber: 'SN-1',
            macAddress: 'aa:bb:cc:dd:ee:ff',
            sysName: 'sw-01',
            sysDescr: null,
            vendor: 'Cisco',
            model: null,
            lastAddress: '10.0.0.5',
            firstSeenAt: '2026-12-24T10:00:00Z',
            lastSeenAt: '2026-12-24T11:00:00Z',
            observationCount: 3,
          },
          suggestion: null,
        },
      ],
      linkCandidate: async () => options.linked ?? true,
      createAssetFromCandidate: async () => (options.created === undefined ? 'asset-new' : options.created),
      ignoreCandidate: async () => options.ignored ?? true,
    };
    const unitOfWork = {
      withTenantContext: async (_claims: unknown, work: (client: unknown) => Promise<unknown>) => work({}),
    };
    const audit = {
      record: async (_client: unknown, event: { action: string; actorUserId: string | null; metadata?: Record<string, unknown> }) => {
        audits.push(event);
      },
    };
    const service = new ConnectorService(
      unitOfWork as unknown as UnitOfWork,
      repository as unknown as ConnectorRepository,
      audit as unknown as AuditPort,
      { evaluateAfterScan: async () => ({ opened: 0, resolved: 0 }) } as never,
    );
    return { service, audits };
  }

  it('lists what nobody has reviewed, with the suggestion the query worked out', async () => {
    const { service } = reviewHarness();
    const candidates = await service.listUnreviewedCandidates(context, 'site-1');

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.seen.serialNumber).toBe('SN-1');
  });

  it('links a candidate to an existing asset and records who decided', async () => {
    const { service, audits } = reviewHarness({ linked: true });
    const result = await service.acceptCandidate(context, 'candidate-1', { assetId: 'asset-9' });

    expect(result.assetId).toBe('asset-9');
    expect(audits[0]?.action).toBe('discovery.candidate.linked');
    expect(audits[0]?.actorUserId).toBe('user-1');
  });

  it('creates an asset from a candidate when a name is given', async () => {
    const { service, audits } = reviewHarness({ created: 'asset-new' });
    const result = await service.acceptCandidate(context, 'candidate-1', {
      createAsset: { name: 'Core switch' },
    });

    expect(result.assetId).toBe('asset-new');
    expect(audits[0]?.action).toBe('discovery.candidate.accepted_as_new_asset');
  });

  it('refuses to accept nothing, or both at once', async () => {
    const { service } = reviewHarness();

    await expect(service.acceptCandidate(context, 'candidate-1', {})).rejects.toThrow(/not both, not neither/);
    await expect(
      service.acceptCandidate(context, 'candidate-1', { assetId: 'a', createAsset: { name: 'n' } }),
    ).rejects.toThrow(/not both, not neither/);
  });

  it('refuses a candidate that is not waiting for review', async () => {
    const { service } = reviewHarness({ linked: false });

    await expect(
      service.acceptCandidate(context, 'candidate-1', { assetId: 'asset-9' }),
    ).rejects.toThrow(/not waiting for review/);
  });

  it('sets a candidate aside without documenting anything', async () => {
    const { service, audits } = reviewHarness({ ignored: true });
    await service.ignoreCandidate(context, 'candidate-1', 'not ours');

    expect(audits[0]?.action).toBe('discovery.candidate.ignored');
  });

  it('will not let a viewer accept a candidate', async () => {
    const { service } = reviewHarness();

    await expect(
      service.acceptCandidate({ ...context, role: 'viewer' }, 'candidate-1', { assetId: 'asset-9' }),
    ).rejects.toThrow();
  });
});
