import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { UnitOfWork } from '../../../database/unit-of-work';
import { TenancyRepository } from '../infrastructure/tenancy.repository';
import { TenancyService } from './tenancy.service';

const caller = { userId: 'user-new', email: 'new@x.test', requestId: 'req-1' };

/**
 * A stand-in for the database function: records the slugs it was asked for and
 * answers with the SQLSTATE the real function raises for each case.
 */
function harness(options: { failWith?: string[]; tenantId?: string } = {}) {
  const client = {} as PoolClient;
  const asked: { name: string; slug: string; requestId?: string | undefined }[] = [];
  const failures = [...(options.failWith ?? [])];
  const unitOfWork = {
    withUserContext: async (_user: unknown, work: (c: PoolClient) => Promise<unknown>) => work(client),
  } as unknown as UnitOfWork;
  const repository = {
    createForSelf: jest.fn(async (_client: PoolClient, input: { name: string; slug: string; requestId?: string }) => {
      asked.push(input);
      const next = failures.shift();
      if (next) throw Object.assign(new Error(next), { code: next });
      return options.tenantId ?? 'tenant-new';
    }),
  } as unknown as TenancyRepository;
  const service = new TenancyService(unitOfWork, repository);
  return { service, asked };
}

describe('TenancyService (unit)', () => {
  it('creates a company from a name and returns the owner role', async () => {
    const { service, asked } = harness();
    await expect(service.createOwnCompany(caller, { name: '  Mirage Bay Resort ' })).resolves.toEqual({
      id: 'tenant-new',
      name: 'Mirage Bay Resort',
      slug: 'mirage-bay-resort',
      role: 'tenant_owner',
    });
    expect(asked).toEqual([{ name: 'Mirage Bay Resort', slug: 'mirage-bay-resort', requestId: 'req-1' }]);
  });

  it('retries a taken address with a suffix instead of refusing the name', async () => {
    const { service, asked } = harness({ failWith: ['TM002', 'TM002'] });
    await expect(service.createOwnCompany(caller, { name: 'Compu Mob' })).resolves.toMatchObject({
      slug: 'compu-mob-3',
    });
    expect(asked.map((entry) => entry.slug)).toEqual(['compu-mob', 'compu-mob-2', 'compu-mob-3']);
  });

  it('refuses an account that already belongs to a company', async () => {
    const { service } = harness({ failWith: ['TM001'] });
    await expect(service.createOwnCompany(caller, { name: 'Second Company' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('does not retry an address the person chose themselves', async () => {
    const { service, asked } = harness({ failWith: ['TM002'] });
    await expect(service.createOwnCompany(caller, { name: 'Compu Mob', slug: 'compumob' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(asked).toHaveLength(1);
  });

  it('rejects a blank name before touching the database', async () => {
    const { service, asked } = harness();
    await expect(service.createOwnCompany(caller, { name: '   ' })).rejects.toBeInstanceOf(BadRequestException);
    expect(asked).toHaveLength(0);
  });

  it('rejects a name longer than the column allows', async () => {
    const { service } = harness();
    await expect(service.createOwnCompany(caller, { name: 'x'.repeat(121) })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('maps the database refusals to the codes the screens read', async () => {
    const invalid = harness({ failWith: ['22023'] });
    await expect(invalid.service.createOwnCompany(caller, { name: 'Company' })).rejects.toMatchObject({
      response: { code: 'COMPANY_NAME_INVALID' },
    });

    const anonymous = harness({ failWith: ['42501'] });
    await expect(anonymous.service.createOwnCompany(caller, { name: 'Company' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('reports an unconfigured database as unavailable, not as a bad request', async () => {
    const service = new TenancyService(null, {} as TenancyRepository);
    await expect(service.createOwnCompany(caller, { name: 'Company' })).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
