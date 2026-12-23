import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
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
}

interface SegmentRow {
  id: string;
  network_id: string;
  cidr: string;
  name: string;
  gateway: string | null;
  vlan_id: string | null;
  provenance: Provenance;
}

interface MemberRow {
  id: string;
  segment_id: string;
  interface_id: string | null;
  asset_id: string | null;
  provenance: Provenance;
}

interface ConnectionRow {
  id: string;
  kind: ConnectionKind;
  label: string | null;
  notes: string | null;
  provenance: Provenance;
}

interface EndpointRow {
  id: string;
  connection_id: string;
  position: number;
  interface_id: string | null;
  asset_id: string | null;
}

const VLAN_COLUMNS = 'id, site_id, vlan_number, name, description, provenance';
const NETWORK_COLUMNS = 'id, site_id, name, kind, description, provenance';
const SEGMENT_COLUMNS = 'id, network_id, text(cidr) as cidr, name, host(gateway) as gateway, vlan_id, provenance';
const MEMBER_COLUMNS = 'id, segment_id, interface_id, asset_id, provenance';
const CONNECTION_COLUMNS = 'id, kind, label, notes, provenance';
const ENDPOINT_COLUMNS = 'id, connection_id, position, interface_id, asset_id';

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
});

const toSegment = (row: SegmentRow): SegmentSummary => ({
  id: row.id,
  networkId: row.network_id,
  cidr: row.cidr,
  name: row.name,
  gateway: row.gateway,
  vlanId: row.vlan_id,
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
});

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

  async listVlans(client: PoolClient, tenantId: string, siteId?: string): Promise<VlanSummary[]> {
    const { rows } = await client.query<VlanRow>(
      `select ${VLAN_COLUMNS} from vlans
        where tenant_id = $1 and ($2::uuid is null or site_id = $2::uuid)
        order by vlan_number`,
      [tenantId, siteId ?? null],
    );
    return rows.map(toVlan);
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
    siteId?: string,
    includeArchived = false,
  ): Promise<NetworkSummary[]> {
    const { rows } = await client.query<NetworkRow>(
      `select ${NETWORK_COLUMNS} from networks
        where tenant_id = $1
          and ($2::uuid is null or site_id = $2::uuid)
          and ($3::boolean or archived_at is null)
        order by name`,
      [tenantId, siteId ?? null, includeArchived],
    );
    return rows.map(toNetwork);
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

  async listSegments(client: PoolClient, tenantId: string, networkId: string): Promise<SegmentSummary[]> {
    const { rows } = await client.query<SegmentRow>(
      `select ${SEGMENT_COLUMNS} from network_segments
        where tenant_id = $1 and network_id = $2 order by cidr`,
      [tenantId, networkId],
    );
    return rows.map(toSegment);
  }

  async findSegment(client: PoolClient, tenantId: string, segmentId: string): Promise<SegmentSummary | null> {
    const { rows } = await client.query<SegmentRow>(
      `select ${SEGMENT_COLUMNS} from network_segments where tenant_id = $1 and id = $2`,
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

  async listMembers(client: PoolClient, tenantId: string, segmentId: string): Promise<SegmentMemberSummary[]> {
    const { rows } = await client.query<MemberRow>(
      `select ${MEMBER_COLUMNS} from segment_members
        where tenant_id = $1 and segment_id = $2 order by created_at`,
      [tenantId, segmentId],
    );
    return rows.map(toMember);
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
    siteId?: string,
    includeArchived = false,
  ): Promise<ConnectionSummary[]> {
    const { rows } = await client.query<ConnectionRow>(
      `select ${CONNECTION_COLUMNS.split(', ').map((column) => `c.${column}`).join(', ')}
         from connections c
        where c.tenant_id = $1
          and ($3::boolean or c.archived_at is null)
          and ($2::uuid is null or exists (
            select 1
              from connection_endpoints e
              join network_interfaces i on i.id = e.interface_id and i.tenant_id = e.tenant_id
              join assets a on a.id = i.asset_id and a.tenant_id = i.tenant_id
             where e.connection_id = c.id and a.site_id = $2::uuid
          ))
        order by c.created_at desc`,
      [tenantId, siteId ?? null, includeArchived],
    );
    const connections = rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      label: row.label,
      notes: row.notes,
      provenance: row.provenance,
      endpoints: [] as ConnectionEndpointSummary[],
    }));
    if (connections.length === 0) return connections;

    const endpoints = await client.query<EndpointRow>(
      `select ${ENDPOINT_COLUMNS} from connection_endpoints
        where tenant_id = $1 and connection_id = any($2::uuid[]) order by connection_id, position`,
      [tenantId, connections.map((connection) => connection.id)],
    );
    const byConnection = new Map<string, ConnectionEndpointSummary[]>();
    for (const row of endpoints.rows) {
      const list = byConnection.get(row.connection_id) ?? [];
      list.push(toEndpoint(row));
      byConnection.set(row.connection_id, list);
    }
    return connections.map((connection) => ({ ...connection, endpoints: byConnection.get(connection.id) ?? [] }));
  }

  async findConnection(client: PoolClient, tenantId: string, connectionId: string): Promise<ConnectionSummary | null> {
    const { rows } = await client.query<ConnectionRow>(
      `select ${CONNECTION_COLUMNS} from connections where tenant_id = $1 and id = $2`,
      [tenantId, connectionId],
    );
    const row = rows[0];
    if (!row) return null;
    const endpoints = await client.query<EndpointRow>(
      `select ${ENDPOINT_COLUMNS} from connection_endpoints
        where tenant_id = $1 and connection_id = $2 order by position`,
      [tenantId, connectionId],
    );
    return {
      id: row.id,
      kind: row.kind,
      label: row.label,
      notes: row.notes,
      provenance: row.provenance,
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
       values ($1, $2, $3, $4, $5, $6) returning ${ENDPOINT_COLUMNS}`,
      [input.tenantId, input.connectionId, input.position, input.interfaceId, input.assetId, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toEndpoint(row);
  }
}
