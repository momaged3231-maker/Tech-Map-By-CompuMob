import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type {
  ConnectionEndpointSummary,
  ConnectionKind,
  ConnectionSummary,
  NetworkKind,
  NetworkSummary,
  Provenance,
  SegmentMemberSummary,
  SegmentSummary,
  VlanSummary,
} from '@techmap/contracts';

interface VlanRow {
  id: string;
  site_id: string;
  vlan_number: number;
  name: string;
  description: string | null;
  provenance: Provenance;
}

interface NetworkRow {
  id: string;
  site_id: string | null;
  name: string;
  kind: NetworkKind;
  description: string | null;
  provenance: Provenance;
  archived_at: Date | null;
}

interface SegmentRow {
  id: string;
  network_id: string;
  cidr: string;
  name: string;
  gateway: string | null;
  vlan_id: string | null;
  vlan_number?: number | null;
  vlan_name?: string | null;
  provenance: Provenance;
}

interface MemberRow {
  id: string;
  segment_id: string;
  interface_id: string | null;
  asset_id: string | null;
  provenance: Provenance;
  created_at: Date;
}

interface ConnectionRow {
  id: string;
  kind: ConnectionKind;
  label: string | null;
  notes: string | null;
  provenance: Provenance;
  archived_at: Date | null;
  /** Selected for the list cursor only; not part of the summary. */
  created_at: Date;
}

interface EndpointRow {
  id: string;
  connection_id: string;
  position: number;
  interface_id: string | null;
  asset_id: string | null;
  /** Resolved names, so a list of connections does not have to print raw ids at a person. */
  asset_tag: string | null;
  asset_name: string | null;
  interface_name: string | null;
}

const VLAN_COLUMNS = 'id, site_id, vlan_number, name, description, provenance';
const NETWORK_COLUMNS = 'id, site_id, name, kind, description, provenance, archived_at';
const SEGMENT_COLUMNS = 'id, network_id, text(cidr) as cidr, name, host(gateway) as gateway, vlan_id, provenance';
/**
 * A subnet with the VLAN a person named.
 *
 * The screen used to print the first eight characters of the VLAN's uuid, because the
 * row carried only the id. The number and the name are one join away, and a technician
 * reading a subnet wants "10 · MB-DATA", not a fragment of an identifier.
 */
const SEGMENT_SELECT = `s.id, s.network_id, text(s.cidr) as cidr, s.name, host(s.gateway) as gateway,
       s.vlan_id, s.provenance, v.vlan_number, v.name as vlan_name`;
const SEGMENT_FROM = `network_segments s
  left join vlans v on v.id = s.vlan_id and v.tenant_id = s.tenant_id`;
const MEMBER_COLUMNS = 'id, segment_id, interface_id, asset_id, provenance, created_at';
const CONNECTION_COLUMNS = 'id, kind, label, notes, provenance, archived_at';
/**
 * An end with the names it points at.
 *
 * The list used to show "interface 1a2b3c4d" because the endpoint carries only ids. The names
 * live one join away, and a technician reading a patch panel wants the switch and the port,
 * not two uuids.
 */
const ENDPOINT_SELECT = `e.id, e.connection_id, e.position, e.interface_id, e.asset_id,
       a.asset_tag, a.name as asset_name, i.name as interface_name
  from connection_endpoints e
  left join network_interfaces i on i.id = e.interface_id and i.tenant_id = e.tenant_id
  left join assets a on a.id = coalesce(e.asset_id, i.asset_id) and a.tenant_id = e.tenant_id`;

/**
 * "This connection belongs to site $2", as SQL.
 *
 * A connection has two ends and each end is either an interface on an asset or an asset on its
 * own - documenting a link between two switches without naming a port is the normal case, and
 * it is what the asset-to-asset endpoints are for. The filter used to join through
 * network_interfaces only, so an asset-to-asset connection matched nothing and never appeared
 * on the Connections screen at all, whatever site it was on. Both shapes are checked now, and
 * the joins are LEFT joins so that an end with no interface still reaches the asset check
 * instead of dropping the whole row.
 */
export const CONNECTION_SITE_FILTER = `($2::uuid is null or exists (
  select 1
    from connection_endpoints e
    left join network_interfaces i on i.id = e.interface_id and i.tenant_id = e.tenant_id
    left join assets via_interface on via_interface.id = i.asset_id and via_interface.tenant_id = i.tenant_id
    left join assets direct on direct.id = e.asset_id and direct.tenant_id = e.tenant_id
   where e.connection_id = c.id
     and (via_interface.site_id = $2::uuid or direct.site_id = $2::uuid)
))`;


const toVlan = (row: VlanRow): VlanSummary => ({
  id: row.id,
  siteId: row.site_id,
  vlanNumber: row.vlan_number,
  name: row.name,
  description: row.description,
  provenance: row.provenance,
});

const toNetwork = (row: NetworkRow): NetworkSummary => ({
  id: row.id,
  siteId: row.site_id,
  name: row.name,
  kind: row.kind,
  description: row.description,
  provenance: row.provenance,
  archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
});

const toSegment = (row: SegmentRow): SegmentSummary => ({
  id: row.id,
  networkId: row.network_id,
  cidr: row.cidr,
  name: row.name,
  gateway: row.gateway,
  vlanId: row.vlan_id,
  vlanNumber: row.vlan_number ?? null,
  vlanName: row.vlan_name ?? null,
  provenance: row.provenance,
});

const toMember = (row: MemberRow): SegmentMemberSummary => ({
  id: row.id,
  segmentId: row.segment_id,
  interfaceId: row.interface_id,
  assetId: row.asset_id,
  provenance: row.provenance,
});

const toEndpoint = (row: EndpointRow): ConnectionEndpointSummary => ({
  id: row.id,
  connectionId: row.connection_id,
  position: row.position,
  interfaceId: row.interface_id,
  assetId: row.asset_id,
  assetTag: row.asset_tag,
  assetName: row.asset_name,
  interfaceName: row.interface_name,
});

/** Sort allowlists for the network lists. */
export const VLAN_SORTS: SortSpec = {
  columns: {
    vlanNumber: { expr: 'vlan_number', cast: 'int' },
    name: { expr: 'name', cast: 'text' },
  },
  default: 'vlanNumber',
  defaultDirection: 'asc',
};

export const NETWORK_SORTS: SortSpec = {
  columns: {
    name: { expr: 'name', cast: 'text' },
    kind: { expr: 'kind::text', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'name',
  defaultDirection: 'asc',
};

/** Members are ordered by when they joined; the list is short but can grow. */
export const MEMBER_SORTS: SortSpec = {
  columns: {
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'createdAt',
  defaultDirection: 'asc',
};

export const SEGMENT_SORTS: SortSpec = {
  columns: {
    cidr: { expr: 'cidr', cast: 'cidr' },
    name: { expr: 'name', cast: 'text' },
  },
  default: 'cidr',
  defaultDirection: 'asc',
};

export const CONNECTION_SORTS: SortSpec = {
  columns: {
    createdAt: { expr: 'c.created_at', cast: 'timestamptz' },
    label: { expr: 'c.label', cast: 'text' },
  },
  default: 'createdAt',
  defaultDirection: 'desc',
};

@Injectable()
export class NetworkRepository {
  async siteExists(client: PoolClient, tenantId: string, siteId: string): Promise<boolean> {
    const { rows } = await client.query('select 1 from sites where tenant_id = $1 and id = $2', [tenantId, siteId]);
    return rows.length > 0;
  }

  async assetExists(client: PoolClient, tenantId: string, assetId: string): Promise<boolean> {
    const { rows } = await client.query('select 1 from assets where tenant_id = $1 and id = $2', [tenantId, assetId]);
    return rows.length > 0;
  }

  async interfaceExists(client: PoolClient, tenantId: string, interfaceId: string): Promise<boolean> {
    const { rows } = await client.query('select 1 from network_interfaces where tenant_id = $1 and id = $2', [
      tenantId,
      interfaceId,
    ]);
    return rows.length > 0;
  }

  async listVlans(
    client: PoolClient,
    tenantId: string,
    options: { siteId?: string | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<VlanSummary>> {
    return pagedQuery<VlanRow, VlanSummary>({
      client,
      select: VLAN_COLUMNS,
      from: 'vlans',
      where: ['tenant_id = $1', '($2::uuid is null or site_id = $2::uuid)'],
      values: [tenantId, options.siteId ?? null],
      page: options.page,
      search: { expr: 'name', value: options.search ?? null },
      map: toVlan,
    });
  }

  async findVlan(client: PoolClient, tenantId: string, vlanId: string): Promise<VlanSummary | null> {
    const { rows } = await client.query<VlanRow>(
      `select ${VLAN_COLUMNS} from vlans where tenant_id = $1 and id = $2`,
      [tenantId, vlanId],
    );
    const row = rows[0];
    return row ? toVlan(row) : null;
  }

  async insertVlan(
    client: PoolClient,
    input: { tenantId: string; siteId: string; vlanNumber: number; name: string; description: string | null; createdBy: string },
  ): Promise<VlanSummary> {
    const { rows } = await client.query<VlanRow>(
      `insert into vlans (tenant_id, site_id, vlan_number, name, description, created_by)
       values ($1, $2, $3, $4, $5, $6) returning ${VLAN_COLUMNS}`,
      [input.tenantId, input.siteId, input.vlanNumber, input.name, input.description, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toVlan(row);
  }

  async updateVlan(
    client: PoolClient,
    input: { tenantId: string; vlanId: string; vlanNumber: number; name: string; description: string | null },
  ): Promise<VlanSummary | null> {
    const { rows } = await client.query<VlanRow>(
      `update vlans set vlan_number = $3, name = $4, description = $5
        where tenant_id = $1 and id = $2 returning ${VLAN_COLUMNS}`,
      [input.tenantId, input.vlanId, input.vlanNumber, input.name, input.description],
    );
    const row = rows[0];
    return row ? toVlan(row) : null;
  }

  async listNetworks(
    client: PoolClient,
    tenantId: string,
    options: { siteId?: string | undefined; includeArchived?: boolean | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<NetworkSummary>> {
    return pagedQuery<NetworkRow, NetworkSummary>({
      client,
      select: NETWORK_COLUMNS,
      from: 'networks',
      where: [
        'tenant_id = $1',
        '($2::uuid is null or site_id = $2::uuid)',
        '($3::boolean or archived_at is null)',
      ],
      values: [tenantId, options.siteId ?? null, options.includeArchived ?? false],
      page: options.page,
      search: { expr: 'name', value: options.search ?? null },
      map: toNetwork,
    });
  }

  async findNetwork(client: PoolClient, tenantId: string, networkId: string): Promise<NetworkSummary | null> {
    const { rows } = await client.query<NetworkRow>(
      `select ${NETWORK_COLUMNS} from networks where tenant_id = $1 and id = $2`,
      [tenantId, networkId],
    );
    const row = rows[0];
    return row ? toNetwork(row) : null;
  }

  async insertNetwork(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string | null;
      name: string;
      kind: NetworkKind;
      description: string | null;
      createdBy: string;
    },
  ): Promise<NetworkSummary> {
    const { rows } = await client.query<NetworkRow>(
      `insert into networks (tenant_id, site_id, name, kind, description, created_by)
       values ($1, $2, $3, $4, $5, $6) returning ${NETWORK_COLUMNS}`,
      [input.tenantId, input.siteId, input.name, input.kind, input.description, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toNetwork(row);
  }

  async updateNetwork(
    client: PoolClient,
    input: { tenantId: string; networkId: string; name: string; kind: NetworkKind; description: string | null },
  ): Promise<NetworkSummary | null> {
    const { rows } = await client.query<NetworkRow>(
      `update networks set name = $3, kind = $4, description = $5
        where tenant_id = $1 and id = $2 returning ${NETWORK_COLUMNS}`,
      [input.tenantId, input.networkId, input.name, input.kind, input.description],
    );
    const row = rows[0];
    return row ? toNetwork(row) : null;
  }

  async listSegments(
    client: PoolClient,
    tenantId: string,
    options: { networkId: string; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<SegmentSummary>> {
    return pagedQuery<SegmentRow, SegmentSummary>({
      client,
      select: SEGMENT_SELECT,
      from: SEGMENT_FROM,
      idExpr: 's.id',
      where: ['s.tenant_id = $1', 's.network_id = $2'],
      values: [tenantId, options.networkId],
      page: options.page,
      search: { expr: 's.name', value: options.search ?? null },
      map: toSegment,
    });
  }

  async findSegment(client: PoolClient, tenantId: string, segmentId: string): Promise<SegmentSummary | null> {
    const { rows } = await client.query<SegmentRow>(
      `select ${SEGMENT_SELECT} from ${SEGMENT_FROM} where s.tenant_id = $1 and s.id = $2`,
      [tenantId, segmentId],
    );
    const row = rows[0];
    return row ? toSegment(row) : null;
  }

  async insertSegment(
    client: PoolClient,
    input: {
      tenantId: string;
      networkId: string;
      cidr: string;
      name: string;
      gateway: string | null;
      vlanId: string | null;
      createdBy: string;
    },
  ): Promise<SegmentSummary> {
    const { rows } = await client.query<SegmentRow>(
      `insert into network_segments (tenant_id, network_id, cidr, name, gateway, vlan_id, created_by)
       values ($1, $2, $3::cidr, $4, $5::inet, $6, $7) returning ${SEGMENT_COLUMNS}`,
      [input.tenantId, input.networkId, input.cidr, input.name, input.gateway, input.vlanId, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toSegment(row);
  }

  async updateSegment(
    client: PoolClient,
    input: {
      tenantId: string;
      segmentId: string;
      cidr: string;
      name: string;
      gateway: string | null;
      vlanId: string | null;
    },
  ): Promise<SegmentSummary | null> {
    const { rows } = await client.query<SegmentRow>(
      `update network_segments set cidr = $3::cidr, name = $4, gateway = $5::inet, vlan_id = $6
        where tenant_id = $1 and id = $2 returning ${SEGMENT_COLUMNS}`,
      [input.tenantId, input.segmentId, input.cidr, input.name, input.gateway, input.vlanId],
    );
    const row = rows[0];
    return row ? toSegment(row) : null;
  }

  async listMembers(
    client: PoolClient,
    tenantId: string,
    segmentId: string,
    page: PageQuery,
  ): Promise<Paged<SegmentMemberSummary>> {
    return pagedQuery<MemberRow, SegmentMemberSummary>({
      client,
      select: MEMBER_COLUMNS,
      from: 'segment_members',
      where: ['tenant_id = $1', 'segment_id = $2'],
      values: [tenantId, segmentId],
      page,
      map: toMember,
    });
  }

  async insertMember(
    client: PoolClient,
    input: { tenantId: string; segmentId: string; interfaceId: string | null; assetId: string | null; createdBy: string },
  ): Promise<SegmentMemberSummary> {
    const { rows } = await client.query<MemberRow>(
      `insert into segment_members (tenant_id, segment_id, interface_id, asset_id, created_by)
       values ($1, $2, $3, $4, $5) returning ${MEMBER_COLUMNS}`,
      [input.tenantId, input.segmentId, input.interfaceId, input.assetId, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toMember(row);
  }

  async listConnections(
    client: PoolClient,
    tenantId: string,
    options: {
      siteId?: string | undefined;
      assetId?: string | undefined;
      includeArchived?: boolean | undefined;
      search?: string | null | undefined;
      page: PageQuery;
    },
  ): Promise<Paged<ConnectionSummary>> {
    const paged = await pagedQuery<ConnectionRow, ConnectionRow>({
      client,
      select: `${CONNECTION_COLUMNS.split(', ').map((column) => `c.${column}`).join(', ')}, c.created_at`,
      from: 'connections c',
      idExpr: 'c.id',
      where: [
        'c.tenant_id = $1',
        '($3::boolean or c.archived_at is null)',
        CONNECTION_SITE_FILTER,
        // Either the device itself is an end, or the port that is an end belongs to it: a
        // patch lead is documented against a port far more often than against the box.
        `($4::uuid is null or exists (
          select 1 from connection_endpoints ce
            left join network_interfaces ni on ni.id = ce.interface_id and ni.tenant_id = ce.tenant_id
           where ce.connection_id = c.id
             and ce.tenant_id = c.tenant_id
             and (ce.asset_id = $4::uuid or ni.asset_id = $4::uuid)))`,
      ],
      values: [tenantId, options.siteId ?? null, options.includeArchived ?? false, options.assetId ?? null],
      page: options.page,
      search: { expr: 'c.label', value: options.search ?? null },
      map: (row) => row,
    });

    const connections = paged.data.map((row) => ({
      id: row.id,
      kind: row.kind,
      label: row.label,
      notes: row.notes,
      provenance: row.provenance,
      archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
      endpoints: [] as ConnectionEndpointSummary[],
    }));
    if (connections.length === 0) return { data: [], page: paged.page };

    const endpoints = await client.query<EndpointRow>(
      `select ${ENDPOINT_SELECT}
        where e.tenant_id = $1 and e.connection_id = any($2::uuid[]) order by e.connection_id, e.position`,
      [tenantId, connections.map((connection) => connection.id)],
    );
    const byConnection = new Map<string, ConnectionEndpointSummary[]>();
    for (const row of endpoints.rows) {
      const list = byConnection.get(row.connection_id) ?? [];
      list.push(toEndpoint(row));
      byConnection.set(row.connection_id, list);
    }
    return {
      data: connections.map((connection) => ({
        ...connection,
        endpoints: byConnection.get(connection.id) ?? [],
      })),
      page: paged.page,
    };
  }

  async findConnection(client: PoolClient, tenantId: string, connectionId: string): Promise<ConnectionSummary | null> {
    const { rows } = await client.query<ConnectionRow>(
      `select ${CONNECTION_COLUMNS} from connections where tenant_id = $1 and id = $2`,
      [tenantId, connectionId],
    );
    const row = rows[0];
    if (!row) return null;
    const endpoints = await client.query<EndpointRow>(
      `select ${ENDPOINT_SELECT}
        where e.tenant_id = $1 and e.connection_id = $2 order by e.position`,
      [tenantId, connectionId],
    );
    return {
      id: row.id,
      kind: row.kind,
      label: row.label,
      notes: row.notes,
      provenance: row.provenance,
      archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
      endpoints: endpoints.rows.map(toEndpoint),
    };
  }

  async insertConnection(
    client: PoolClient,
    input: { id: string; tenantId: string; kind: ConnectionKind; label: string | null; notes: string | null; createdBy: string },
  ): Promise<void> {
    await client.query(
      `insert into connections (id, tenant_id, kind, label, notes, created_by)
       values ($1, $2, $3, $4, $5, $6)`,
      [input.id, input.tenantId, input.kind, input.label, input.notes, input.createdBy],
    );
  }

  async updateConnection(
    client: PoolClient,
    input: { tenantId: string; connectionId: string; kind: ConnectionKind; label: string | null; notes: string | null },
  ): Promise<ConnectionSummary | null> {
    const { rows } = await client.query<ConnectionRow>(
      `update connections set kind = $3, label = $4, notes = $5
        where tenant_id = $1 and id = $2 returning ${CONNECTION_COLUMNS}`,
      [input.tenantId, input.connectionId, input.kind, input.label, input.notes],
    );
    const row = rows[0];
    return row ? this.findConnection(client, input.tenantId, row.id) : null;
  }

  async insertEndpoint(
    client: PoolClient,
    input: {
      tenantId: string;
      connectionId: string;
      position: number;
      interfaceId: string | null;
      assetId: string | null;
      createdBy: string;
    },
  ): Promise<ConnectionEndpointSummary> {
    const { rows } = await client.query<EndpointRow>(
      `insert into connection_endpoints (tenant_id, connection_id, position, interface_id, asset_id, created_by)
       values ($1, $2, $3, $4, $5, $6)
       returning id, connection_id, position, interface_id, asset_id, null::text as asset_tag, null::text as asset_name, null::text as interface_name`,
      [input.tenantId, input.connectionId, input.position, input.interfaceId, input.assetId, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toEndpoint(row);
  }
}
