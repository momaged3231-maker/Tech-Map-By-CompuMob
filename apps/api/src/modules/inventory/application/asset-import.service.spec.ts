import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetRepository } from '../infrastructure/asset.repository';
import { AssetImportService } from './asset-import.service';

const HEADER = 'siteId,siteName,name,status,serialNumber,notes';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

function harness(sites: Record<string, string> = { 'head office': 'site-1' }) {
  const client = {} as PoolClient;
  const auditCalls: AuditEvent[] = [];
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (c: PoolClient) => Promise<unknown>) => work(client),
  } as unknown as UnitOfWork;
  const audit: AuditPort = {
    record: async (_client, event) => {
      auditCalls.push(event);
    },
  };
  const repository = {
    findSitesByNames: jest.fn(async () => new Map(Object.entries(sites))),
    insertAsset: jest.fn(async (_client: PoolClient, input: { name: string }) => ({ id: `asset-${input.name}` })),
  };
  const service = new AssetImportService(unitOfWork, audit, repository as unknown as AssetRepository);
  return { service, repository, auditCalls };
}

describe('AssetImportService (unit)', () => {
  it('previews a clean file, resolving each site name to the site it matched', async () => {
    const { service, repository } = harness();

    const preview = await service.preview(
      context,
      `${HEADER}\n,Head Office,Core switch,active,SN-1,\n,head office,Lobby AP,,,\n`,
    );

    expect(preview.problems).toEqual([]);
    expect(preview.totals).toEqual({ rows: 2, ready: 2, blocked: 0 });
    expect(preview.rows.map((row) => row.resolvedSiteId)).toEqual(['site-1', 'site-1']);
    expect(preview.rows[1]?.status).toBe('active');
    expect(repository.findSitesByNames).toHaveBeenCalledWith(expect.anything(), 'tenant-1', ['Head Office', 'head office']);
  });

  it('previews nothing at all when the file has a bad row, and says which line', async () => {
    const { service } = harness();

    const preview = await service.preview(context, `${HEADER}\n,Head office,,active,,\n`);

    expect(preview.rows).toHaveLength(1);
    expect(preview.problems[0]).toMatchObject({ line: 2, field: 'name' });
    expect(preview.totals).toEqual({ rows: 1, ready: 0, blocked: 1 });
  });

  it('reports a site name that matches nothing here, rather than guessing a site', async () => {
    const { service } = harness();

    const preview = await service.preview(context, `${HEADER}\n,Nowhere depot,Switch,active,,\n`);

    expect(preview.problems).toHaveLength(1);
    expect(preview.problems[0]).toMatchObject({ line: 2, field: 'siteName' });
    expect(preview.problems[0]?.message).toContain('No site called "Nowhere depot"');
    expect(preview.rows[0]?.resolvedSiteId).toBeNull();
    expect(preview.totals.blocked).toBe(1);
  });

  it('imports every row, on the site each one named, and records one audit event', async () => {
    const { service, repository, auditCalls } = harness();

    const result = await service.import(
      context,
      `${HEADER}\n,Head office,Core switch,active,SN-1,Rack 4\n,Head office,Lobby AP,active,,\n`,
    );

    expect(result).toEqual({ created: 2, siteIds: ['site-1'] });
    expect(repository.insertAsset).toHaveBeenCalledTimes(2);
    expect(repository.insertAsset).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        tenantId: 'tenant-1',
        siteId: 'site-1',
        name: 'Core switch',
        serialNumber: 'SN-1',
        notes: 'Rack 4',
        createdBy: 'user-1',
      }),
    );
    expect(auditCalls).toHaveLength(1);
    expect(auditCalls[0]).toMatchObject({
      action: 'asset.imported',
      metadata: { created: 2, siteIds: ['site-1'] },
    });
  });

  it('writes nothing when any row is unusable, and hands back the same problems a preview would', async () => {
    const { service, repository, auditCalls } = harness();

    await expect(
      service.import(context, `${HEADER}\n,Head office,Core switch,active,,\n,Nowhere depot,Switch,active,,\n`),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    expect(repository.insertAsset).not.toHaveBeenCalled();
    expect(auditCalls).toHaveLength(0);
  });

  it('refuses a role that cannot create assets, before it reads the file', async () => {
    const { service, repository } = harness();

    await expect(service.preview({ ...context, role: 'viewer' }, `${HEADER}\n`)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.import({ ...context, role: 'viewer' }, `${HEADER}\n`)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(repository.findSitesByNames).not.toHaveBeenCalled();
  });
});
