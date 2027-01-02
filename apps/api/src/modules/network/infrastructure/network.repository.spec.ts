import type { PoolClient } from 'pg';
import { CONNECTION_SORTS, NetworkRepository } from './network.repository';

/**
 * Which site a connection belongs to.
 *
 * The bug this covers: the site filter joined `connection_endpoints` to `network_interfaces`
 * and then to `assets`, so an end recorded as a whole asset (interface_id null) matched
 * nothing. A connection between two switches - the normal way to document a link when nobody
 * noted the port - was invisible on the Connections screen of the site it was on.
 *
 * There is no Postgres in this suite, so the client below applies the filter the way the
 * database would: it answers "does this connection belong to this site" by looking for the
 * branch that reads an asset straight off the endpoint. Before the fix that branch was not in
 * the SQL, the fake returned nothing, and these tests failed - which is the point of them.
 */

const TENANT = '11111111-1111-4111-8111-111111111111';
const SITE = '22222222-2222-4222-8222-222222222222';
const OTHER_SITE = '33333333-3333-4333-8333-333333333333';

interface FakeEndpoint {
  id: string;
  connection_id: string;
  position: number;
  interface_id: string | null;
  asset_id: string | null;
}

interface FakeConnection {
  id: string;
  kind: string;
  label: string | null;
  notes: string | null;
  provenance: string;
  archived_at: Date | null;
  created_at: Date;
  endpoints: FakeEndpoint[];
  /** The site each end resolves to, already worked out the way the schema defines it. */
  sites: string[];
}

function connection(id: string, label: string, sites: string[], endpoints: FakeEndpoint[]): FakeConnection {
  return {
    id,
    kind: 'physical',
    label,
    notes: null,
    provenance: 'manual',
    archived_at: null,
    created_at: new Date('2026-12-20T09:00:00Z'),
    endpoints,
    sites,
  };
}

class FakeClient {
  readonly statements: { sql: string; values: unknown[] }[] = [];

  constructor(private readonly connections: FakeConnection[]) {}

  async query(sql: string, values: unknown[] = []): Promise<{ rows: unknown[] }> {
    this.statements.push({ sql, values });

    if (sql.includes('count(*)')) {
      return { rows: [{ total: this.visible(sql, values).length }] };
    }

    // The list query also mentions connection_endpoints, inside the site predicate, so the
    // endpoint query is recognised by reading the table itself rather than by naming it.
    if (sql.startsWith('select e.id, e.connection_id')) {
      const ids = (values[1] as string[]) ?? [];
      return {
        rows: this.connections
          .filter((row) => ids.includes(row.id))
          .flatMap((row) => row.endpoints),
      };
    }

    if (sql.includes('from connections c')) {
      return {
        rows: this.visible(sql, values).map((row) => ({
          ...row,
          __cursor_value: row.created_at.toISOString(),
        })),
      };
    }

    throw new Error(`Unexpected statement: ${sql}`);
  }

  /**
   * What the database would return for the site filter in this SQL. An asset-to-asset end is
   * only reachable when the predicate reads `asset_id` off the endpoint itself.
   */
  private visible(sql: string, values: unknown[]): FakeConnection[] {
    const siteId = values[1] as string | null;
    if (!siteId) return this.connections;

    const readsAssetEnds = /direct\.id\s*=\s*e\.asset_id/.test(sql);
    const readsInterfaceEnds = /i\.id\s*=\s*e\.interface_id/.test(sql);
    if (!readsInterfaceEnds) throw new Error('The site filter no longer follows interfaces.');

    return this.connections.filter((row) =>
      row.endpoints.some((endpoint) => {
        if (endpoint.interface_id && !readsInterfaceEnds) return false;
        if (!endpoint.interface_id && !readsAssetEnds) return false;
        return true;
      }) && row.sites.includes(siteId),
    );
  }
}

function page() {
  return {
    limit: 25,
    cursor: null,
    sortKey: CONNECTION_SORTS.default,
    sort: CONNECTION_SORTS.columns[CONNECTION_SORTS.default]!,
    direction: CONNECTION_SORTS.defaultDirection,
    count: true,
  };
}

const assetToAsset = connection(
  'c-assets',
  'Core switch to access switch',
  [SITE],
  [
    { id: 'e1', connection_id: 'c-assets', position: 0, interface_id: null, asset_id: 'asset-a' },
    { id: 'e2', connection_id: 'c-assets', position: 1, interface_id: null, asset_id: 'asset-b' },
  ],
);

const interfaceToInterface = connection(
  'c-interfaces',
  'Patch panel to port 12',
  [SITE],
  [
    { id: 'e3', connection_id: 'c-interfaces', position: 0, interface_id: 'if-1', asset_id: 'asset-a' },
    { id: 'e4', connection_id: 'c-interfaces', position: 1, interface_id: 'if-2', asset_id: 'asset-b' },
  ],
);

const elsewhere = connection(
  'c-other-site',
  'Another site',
  [OTHER_SITE],
  [
    { id: 'e5', connection_id: 'c-other-site', position: 0, interface_id: null, asset_id: 'asset-z' },
    { id: 'e6', connection_id: 'c-other-site', position: 1, interface_id: null, asset_id: 'asset-y' },
  ],
);

describe('NetworkRepository.listConnections', () => {
  it('lists a connection whose two ends are whole assets', async () => {
    const client = new FakeClient([assetToAsset, interfaceToInterface, elsewhere]);

    const result = await new NetworkRepository().listConnections(client as unknown as PoolClient, TENANT, {
      siteId: SITE,
      page: page(),
    });

    expect(result.data.map((row) => row.id)).toContain('c-assets');
    const listed = result.data.find((row) => row.id === 'c-assets');
    expect(listed?.endpoints.map((endpoint) => endpoint.assetId)).toEqual(['asset-a', 'asset-b']);
    expect(listed?.endpoints.every((endpoint) => endpoint.interfaceId === null)).toBe(true);
  });

  it('still lists a connection recorded interface to interface', async () => {
    const client = new FakeClient([assetToAsset, interfaceToInterface, elsewhere]);

    const result = await new NetworkRepository().listConnections(client as unknown as PoolClient, TENANT, {
      siteId: SITE,
      page: page(),
    });

    expect(result.data.map((row) => row.id)).toContain('c-interfaces');
  });

  it('passes the asset id through as a fourth parameter, and asks for both kinds of end', async () => {
    const client = new FakeClient([assetToAsset, interfaceToInterface]);

    await new NetworkRepository().listConnections(client as unknown as PoolClient, TENANT, {
      assetId: 'asset-a',
      page: page(),
    });

    const list = client.statements.find((statement) => statement.sql.includes('from connections c'));
    expect(list).toBeDefined();
    // The predicate has to read the device end and the port end: a patch lead is documented
    // against a port far more often than against the box.
    expect(list?.sql).toContain('ce.asset_id = $4::uuid');
    expect(list?.sql).toContain('ni.asset_id = $4::uuid');
    expect(list?.values[3]).toBe('asset-a');
  });

  it('does not list a connection on another site', async () => {
    const client = new FakeClient([assetToAsset, interfaceToInterface, elsewhere]);

    const result = await new NetworkRepository().listConnections(client as unknown as PoolClient, TENANT, {
      siteId: SITE,
      page: page(),
    });

    expect(result.data.map((row) => row.id)).not.toContain('c-other-site');
    expect(result.page.total).toBe(2);
  });

  it('passes the site id as the second parameter, and every statement keeps it', async () => {
    const client = new FakeClient([assetToAsset]);

    await new NetworkRepository().listConnections(client as unknown as PoolClient, TENANT, {
      siteId: SITE,
      page: page(),
    });

    // The count and the page carry the filter; the endpoint query afterwards is by id.
    const filtered = client.statements.filter((statement) => statement.sql.includes('c.tenant_id = $1'));
    expect(filtered).toHaveLength(2); // the count, and the page
    for (const statement of filtered) {
      expect(statement.values[1]).toBe(SITE);
      expect(statement.sql).toContain('via_interface.site_id = $2::uuid');
      expect(statement.sql).toContain('direct.site_id = $2::uuid');
    }
  });
});
