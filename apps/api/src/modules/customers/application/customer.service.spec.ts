import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import { UnitOfWork } from '../../../database/unit-of-work';
import { CustomerRepository } from '../infrastructure/customer.repository';
import { parsePageQuery } from '../../../common/pagination';
import { CUSTOMER_SORTS } from '../infrastructure/customer.repository';
import { CustomerService } from './customer.service';
import type { RequestContext } from '../../../common/request-context';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const CUSTOMER = {
  id: 'customer-1',
  name: 'Acme',
  createdAt: '2026-12-23T00:00:00.000Z',
  archivedAt: null,
  mobile: null,
  locationText: null,
  latitude: null,
  longitude: null,
};

function harness(options: { auditThrows?: boolean; customerMissing?: boolean } = {}) {
  const client = {} as PoolClient;
  const statements: string[] = [];
  const auditCalls: { event: AuditEvent; client: PoolClient }[] = [];
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (c: PoolClient) => Promise<unknown>) => {
      statements.push('begin');
      try {
        const result = await work(client);
        statements.push('commit');
        return result;
      } catch (error) {
        statements.push('rollback');
        throw error;
      }
    },
  } as unknown as UnitOfWork;
  const audit: AuditPort = {
    record: async (receivedClient, event) => {
      auditCalls.push({ event, client: receivedClient });
      if (options.auditThrows) throw new Error('audit insert failed');
    },
  };
  const repository = {
    insertCustomer: async (_client: PoolClient, input: Record<string, unknown>) => ({
      ...CUSTOMER,
      mobile: (input.mobile as string | null) ?? null,
      locationText: (input.locationText as string | null) ?? null,
      latitude: (input.latitude as number | null) ?? null,
      longitude: (input.longitude as number | null) ?? null,
    }),
    findCustomer: async () => (options.customerMissing ? null : CUSTOMER),
    listCustomers: async () => ({
      data: [CUSTOMER],
      page: { limit: 25, total: 1, nextCursor: null },
    }),
    // The real query is scoped by tenant and id, so a row outside it comes back null; the
    // harness keeps that shape, which is what the 404 case leans on.
    updateCustomer: async (_client: PoolClient, input: { customerId: string; name?: string }) =>
      input.customerId === 'missing'
        ? null
        : { ...CUSTOMER, ...(input.name === undefined ? {} : { name: input.name }) },
    insertSite: async () => ({ id: 'site-1', customerId: 'customer-1', name: 'HQ', createdAt: '2026-12-23T00:00:00.000Z' }),
    listSites: async () => [],
  } as unknown as CustomerRepository;
  return { service: new CustomerService(unitOfWork, audit, repository), statements, auditCalls, client };
}

describe('CustomerService (unit)', () => {
  it('refuses a viewer create before touching the database', async () => {
    const { service, statements } = harness();
    await expect(service.create({ ...context, role: 'viewer' }, 'Acme')).rejects.toBeInstanceOf(ForbiddenException);
    expect(statements).toHaveLength(0);
  });

  it('writes the audit event through the same client as the mutation', async () => {
    const { service, client, auditCalls } = harness();
    const created = await service.create(context, 'Acme');
    expect(created.id).toBe('customer-1');
    expect(auditCalls).toHaveLength(1);
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      tenantId: 'tenant-1',
      actorUserId: 'user-1',
      action: 'customer.created',
      targetType: 'customer',
      targetId: 'customer-1',
      requestId: 'req-1',
    });
  });

  it('fails the mutation when the audit write fails', async () => {
    const { service, statements } = harness({ auditThrows: true });
    await expect(service.create(context, 'Acme')).rejects.toThrow('audit insert failed');
    expect(statements).toContain('rollback');
    expect(statements).not.toContain('commit');
  });

  it('allows an auditor to list and a viewer to list', async () => {
    const { service } = harness();
    const firstPage = parsePageQuery({}, CUSTOMER_SORTS);
    await expect(service.list({ ...context, role: 'auditor' }, { page: firstPage })).resolves.toMatchObject({
      page: { total: 1 },
    });
    await expect(service.list({ ...context, role: 'viewer' }, { page: firstPage })).resolves.toMatchObject({
      data: [{ id: 'customer-1' }],
    });
  });

  it('keeps the mobile as typed and reads the coordinates out of a pasted Maps link', async () => {
    const { service, auditCalls } = harness();
    const created = await service.create(context, 'Acme', {
      mobile: ' +20 101 512 7005 ',
      locationText: 'https://www.google.com/maps/@24.7136,46.6753,17z',
    });
    expect(created.mobile).toBe('+20 101 512 7005');
    expect(created.latitude).toBeCloseTo(24.7136);
    expect(created.longitude).toBeCloseTo(46.6753);
    expect(auditCalls[0]?.event.metadata).toMatchObject({ mobile: true, location: true, coordinates: true });
  });

  it('stores a location with no coordinates as text alone, and a blank one as nothing', async () => {
    const { service } = harness();
    const created = await service.create(context, 'Acme', { mobile: '  ', locationText: ' 12 Nile Street, Luxor ' });
    expect(created.mobile).toBeNull();
    expect(created.locationText).toBe('12 Nile Street, Luxor');
    expect(created.latitude).toBeNull();
  });

  it('returns 404 when renaming a customer that is not in the tenant', async () => {
    const { service } = harness();
    await expect(service.rename(context, 'missing', 'New name')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reads one customer for a viewer without writing an audit event', async () => {
    const { service, auditCalls } = harness();
    const found = await service.find({ ...context, role: 'viewer' }, 'customer-1');
    expect(found).toMatchObject({ id: 'customer-1', name: 'Acme', archivedAt: null });
    expect(auditCalls).toHaveLength(0);
  });

  it('returns 404 when the customer is not in the tenant', async () => {
    const { service } = harness({ customerMissing: true });
    await expect(service.find(context, 'someone-elses')).rejects.toBeInstanceOf(NotFoundException);
  });
});
