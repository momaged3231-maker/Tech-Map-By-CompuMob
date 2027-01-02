import { BadRequestException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { SearchHit } from '@techmap/contracts';
import { UnitOfWork } from '../../../database/unit-of-work';
import type { RequestContext } from '../../../common/request-context';
import type { SearchRepository } from '../infrastructure/search.repository';
import { parseTypes, SearchService } from './search.service';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'technician',
  requestId: 'req-1',
};

const hit = (overrides: Partial<SearchHit> = {}): SearchHit => ({
  type: 'asset',
  id: 'asset-1',
  title: 'Core switch',
  subtitle: 'SW-0001 · FOC2345X0AB',
  matched: 'serialNumber',
  siteId: 'site-1',
  customerId: 'customer-1',
  href: '/assets?siteId=site-1',
  ...overrides,
});

function harness(options: { rows?: SearchHit[] } = {}) {
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (client: PoolClient) => Promise<unknown>) =>
      work({} as PoolClient),
  } as unknown as UnitOfWork;
  const calls: { term: string; types: readonly string[]; limit: number }[] = [];
  const repository = {
    search: async (
      _client: PoolClient,
      _tenantId: string,
      received: { term: string; types: readonly string[]; limit: number },
    ) => {
      calls.push(received);
      return options.rows ?? [];
    },
  } as unknown as SearchRepository;
  return { service: new SearchService(unitOfWork, repository), calls };
}

describe('SearchService (unit)', () => {
  it('refuses a one-character term before touching the database', async () => {
    const { service, calls } = harness();
    await expect(service.search(context, { term: ' a ' })).rejects.toBeInstanceOf(BadRequestException);
    expect(calls).toHaveLength(0);
  });

  it('searches every type when none is named', async () => {
    const { service, calls } = harness();
    await service.search(context, { term: '10.20.0.5' });
    expect(calls[0]?.types).toEqual(['asset', 'site', 'customer', 'network', 'document']);
    expect(calls[0]?.term).toBe('10.20.0.5');
  });

  it('rejects an unknown type instead of returning an empty list', () => {
    expect(() => parseTypes('asset,assets')).toThrow(BadRequestException);
    expect(parseTypes('asset, site ,asset')).toEqual(['asset', 'site']);
  });

  it('says the list is truncated when more rows matched than the limit', async () => {
    const rows = Array.from({ length: 4 }, (_, index) => hit({ id: `asset-${index}` }));
    const { service } = harness({ rows });
    const results = await service.search(context, { term: 'switch', limit: 3 });
    expect(results.hits).toHaveLength(3);
    expect(results.truncated).toBe(true);
    expect(results.searchedTypes).toEqual(['asset', 'site', 'customer', 'network', 'document', 'connection']);
  });

  it('returns a complete list without the truncated flag', async () => {
    const { service } = harness({ rows: [hit()] });
    const results = await service.search(context, { term: 'FOC2345X0AB', types: 'asset' });
    expect(results.truncated).toBe(false);
    expect(results.hits[0]?.matched).toBe('serialNumber');
    expect(results.searchedTypes).toEqual(['asset']);
  });

  it('leaves out a type the role cannot read rather than failing the whole search', async () => {
    const { service, calls } = harness();
    const results = await service.search({ ...context, role: 'no_such_role' }, { term: 'switch' });
    expect(results.hits).toEqual([]);
    expect(results.searchedTypes).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});
