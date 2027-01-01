import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import type { UnitOfWork } from '../../../database/unit-of-work';
import type { WorkRepository } from '../infrastructure/work.repository';
import { WorkService } from './work.service';

const context: RequestContext = {
  userId: '11111111-1111-1111-1111-111111111111',
  tenantId: '22222222-2222-2222-2222-222222222222',
  role: 'tenant_admin',
  requestId: 'req-1',
} as RequestContext;

const alert = {
  id: '33333333-3333-3333-3333-333333333333',
  kind: 'device_down',
  siteId: '44444444-4444-4444-4444-444444444444',
  assetId: '55555555-5555-5555-5555-555555555555',
  detectedAt: '2026-12-26T09:00:00.000Z',
  detail: { absentRuns: 3 },
  siteName: 'Beach Annex',
  assetTag: 'TM-000001',
  assetName: 'Lobby camera',
};

function harness() {
  const client = { query: jest.fn() };
  const unitOfWork = { withTenantContext: async (_claims: unknown, work: (c: unknown) => unknown) => work(client) };
  const audit = { record: jest.fn(async () => undefined) } as unknown as AuditPort;
  const repository = {
    alertForFault: jest.fn(async () => alert),
    faultForAlert: jest.fn(async () => null),
    insertFault: jest.fn(async () => ({ id: 'fault-1', siteId: alert.siteId, assetId: alert.assetId, symptom: 'x' })),
    findFault: jest.fn(async () => ({ id: 'fault-1', siteId: alert.siteId, closedAt: null, siteName: 'Beach Annex', openedAt: '2026-12-26T09:00:00.000Z' })),
    findVisit: jest.fn(async () => ({ id: 'visit-1', siteId: alert.siteId, performedOn: '2026-12-27', siteName: 'Beach Annex' })),
    closeFault: jest.fn(async () => ({ id: 'fault-1', closedAt: '2026-12-27T12:00:00.000Z' })),
    siteExists: jest.fn(async () => true),
    assetSite: jest.fn(async () => alert.siteId),
    projectLinkedToSite: jest.fn(async () => true),
    insertVisit: jest.fn(async () => ({ id: 'visit-1', siteId: alert.siteId, performedOn: '2026-12-27' })),
  };
  const service = new WorkService(unitOfWork as unknown as UnitOfWork, repository as unknown as WorkRepository, audit);
  return { service, repository };
}

describe('WorkService (unit)', () => {
  it('turns an alert into one fault, carrying the alert time and the alert sentence', async () => {
    const { service, repository } = harness();
    await service.faultFromAlert(context, alert.id);

    expect(repository.insertFault).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        alertId: alert.id,
        assetId: alert.assetId,
        openedAt: alert.detectedAt,
        symptom: 'TM-000001 Lobby camera stopped answering: missing from 3 scans in a row.',
      }),
    );
  });

  it('refuses a second fault from the same alert, and says which one exists', async () => {
    const { service, repository } = harness();
    repository.faultForAlert.mockResolvedValueOnce({ id: 'fault-1' } as never);

    await expect(service.faultFromAlert(context, alert.id)).rejects.toMatchObject({
      response: { code: 'FAULT_EXISTS', faultId: 'fault-1' },
    });
  });

  it('refuses an alert that is not something to work on', async () => {
    const { service, repository } = harness();
    repository.alertForFault.mockResolvedValueOnce({ ...alert, kind: 'device_back_up' } as never);

    await expect(service.faultFromAlert(context, alert.id)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('closes a fault with a visit to the same site', async () => {
    const { service, repository } = harness();
    await service.closeFault(context, 'fault-1', 'visit-1');
    expect(repository.closeFault).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ faultId: 'fault-1', visitId: 'visit-1' }),
    );
  });

  it('refuses to close a fault with a visit to another site', async () => {
    const { service, repository } = harness();
    repository.findVisit.mockResolvedValueOnce({
      id: 'visit-2',
      siteId: 'other-site',
      performedOn: '2026-12-27',
      siteName: 'Another site',
    } as never);

    await expect(service.closeFault(context, 'fault-1', 'visit-2')).rejects.toMatchObject({
      response: { code: 'VISIT_OTHER_SITE' },
    });
    expect(repository.closeFault).not.toHaveBeenCalled();
  });

  it('refuses to close a fault that is already closed', async () => {
    const { service, repository } = harness();
    repository.findFault.mockResolvedValueOnce({
      id: 'fault-1',
      siteId: alert.siteId,
      closedAt: '2026-12-26T10:00:00.000Z',
      siteName: 'Beach Annex',
    } as never);

    await expect(service.closeFault(context, 'fault-1', 'visit-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses a project the site is not linked to, instead of letting the foreign key answer', async () => {
    const { service, repository } = harness();
    repository.projectLinkedToSite.mockResolvedValueOnce(false);

    await expect(
      service.recordVisit(context, {
        siteId: alert.siteId,
        projectId: '66666666-6666-6666-6666-666666666666',
        summary: 'Replaced the injector',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.insertVisit).not.toHaveBeenCalled();
  });

  it('records a visit with the project it belongs to', async () => {
    const { service, repository } = harness();
    const projectId = '66666666-6666-6666-6666-666666666666';

    await service.recordVisit(context, { siteId: alert.siteId, projectId, summary: 'Replaced the injector' });

    expect(repository.insertVisit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ siteId: alert.siteId, projectId }),
    );
  });
});
