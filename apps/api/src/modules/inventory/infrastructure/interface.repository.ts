import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AddressSummary, InterfaceKind, InterfaceSummary, Provenance } from '@techmap/contracts';
import { pagedQuery, type PageQuery, type Paged, type SortSpec } from '../../../common/pagination';

interface InterfaceRow {
  id: string;
  asset_id: string;
  name: string;
  mac_address: string | null;
  kind: InterfaceKind;
  provenance: Provenance;
  created_at: Date;
}

interface AddressRow {
  id: string;
  interface_id: string;
  address: string;
  family: number;
  is_primary: boolean;
  provenance: Provenance;
  created_at: Date;
}

const INTERFACE_COLUMNS = 'id, asset_id, name, mac_address, kind, provenance, created_at';
const ADDRESS_COLUMNS = 'id, interface_id, host(address) as address, family(address) as family, is_primary, provenance, created_at';
// The paged list orders by the stored `inet` value, not by the text the client
// reads, so the page boundary and the ordering agree: a qualified name in ORDER BY
// cannot be confused with the `address` output alias.
const ADDRESS_LIST_COLUMNS =
  'a.id, a.interface_id, host(a.address) as address, family(a.address) as family, a.is_primary, a.provenance, a.created_at';

/** Sort allowlists for the two child lists of an asset. */
export const INTERFACE_SORTS: SortSpec = {
  columns: {
    name: { expr: 'name', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'name',
  defaultDirection: 'asc',
};

export const ADDRESS_SORTS: SortSpec = {
  columns: {
    address: { expr: 'a.address', cast: 'inet' },
    createdAt: { expr: 'a.created_at', cast: 'timestamptz' },
  },
  default: 'address',
  defaultDirection: 'asc',
};

function toInterface(row: InterfaceRow): InterfaceSummary {
  return {
    id: row.id,
    assetId: row.asset_id,
    name: row.name,
    macAddress: row.mac_address,
    kind: row.kind,
    provenance: row.provenance,
    createdAt: row.created_at.toISOString(),
  };
}

function toAddress(row: AddressRow): AddressSummary {
  return {
    id: row.id,
    interfaceId: row.interface_id,
    address: row.address,
    family: row.family === 6 ? 6 : 4,
    isPrimary: row.is_primary,
    provenance: row.provenance,
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class InterfaceRepository {
  async listInterfaces(
    client: PoolClient,
    tenantId: string,
    assetId: string,
    page: PageQuery,
  ): Promise<Paged<InterfaceSummary>> {
    return pagedQuery<InterfaceRow, InterfaceSummary>({
      client,
      select: INTERFACE_COLUMNS,
      from: 'network_interfaces',
      where: ['tenant_id = $1', 'asset_id = $2'],
      values: [tenantId, assetId],
      page,
      map: toInterface,
    });
  }

  async findInterface(client: PoolClient, tenantId: string, interfaceId: string): Promise<InterfaceSummary | null> {
    const { rows } = await client.query<InterfaceRow>(
      `select ${INTERFACE_COLUMNS} from network_interfaces where tenant_id = $1 and id = $2`,
      [tenantId, interfaceId],
    );
    const row = rows[0];
    return row ? toInterface(row) : null;
  }

  async insertInterface(
    client: PoolClient,
    input: { tenantId: string; assetId: string; name: string; macAddress: string | null; kind: InterfaceKind; createdBy: string },
  ): Promise<InterfaceSummary> {
    const { rows } = await client.query<InterfaceRow>(
      `insert into network_interfaces (tenant_id, asset_id, name, mac_address, kind, created_by)
       values ($1, $2, $3, $4, $5, $6) returning ${INTERFACE_COLUMNS}`,
      [input.tenantId, input.assetId, input.name, input.macAddress, input.kind, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toInterface(row);
  }

  async updateInterface(
    client: PoolClient,
    input: { tenantId: string; interfaceId: string; name: string; macAddress: string | null; kind: InterfaceKind },
  ): Promise<InterfaceSummary | null> {
    const { rows } = await client.query<InterfaceRow>(
      `update network_interfaces set name = $3, mac_address = $4, kind = $5
        where tenant_id = $1 and id = $2 returning ${INTERFACE_COLUMNS}`,
      [input.tenantId, input.interfaceId, input.name, input.macAddress, input.kind],
    );
    const row = rows[0];
    return row ? toInterface(row) : null;
  }

  async listAddresses(
    client: PoolClient,
    tenantId: string,
    interfaceId: string,
    page: PageQuery,
  ): Promise<Paged<AddressSummary>> {
    return pagedQuery<AddressRow, AddressSummary>({
      client,
      select: ADDRESS_LIST_COLUMNS,
      from: 'interface_addresses a',
      where: ['a.tenant_id = $1', 'a.interface_id = $2'],
      values: [tenantId, interfaceId],
      page,
      idExpr: 'a.id',
      map: toAddress,
    });
  }

  async findAddress(client: PoolClient, tenantId: string, addressId: string): Promise<AddressSummary | null> {
    const { rows } = await client.query<AddressRow>(
      `select ${ADDRESS_COLUMNS} from interface_addresses where tenant_id = $1 and id = $2`,
      [tenantId, addressId],
    );
    const row = rows[0];
    return row ? toAddress(row) : null;
  }

  /**
   * Who else in this tenant already records this address.
   *
   * An address is one place on the network. Two interfaces claiming it is either a mistake
   * being made now or a mistake already in the record, and either way the person writing it
   * should be told which interface holds it rather than finding out from a duplicate that
   * works on neither.
   */
  async otherClaims(
    client: PoolClient,
    input: { tenantId: string; address: string; exceptInterfaceId: string },
  ): Promise<{ interfaceId: string; interfaceName: string; assetTag: string; assetName: string }[]> {
    const { rows } = await client.query<{
      interface_id: string;
      interface_name: string;
      asset_tag: string;
      asset_name: string;
    }>(
      `select a.interface_id, i.name as interface_name, ast.asset_tag, ast.name as asset_name
         from interface_addresses a
         join network_interfaces i on i.id = a.interface_id and i.tenant_id = a.tenant_id
         join assets ast on ast.id = i.asset_id and ast.tenant_id = i.tenant_id
        where a.tenant_id = $1 and a.address = $2::inet and a.interface_id <> $3`,
      [input.tenantId, input.address, input.exceptInterfaceId],
    );
    return rows.map((row) => ({
      interfaceId: row.interface_id,
      interfaceName: row.interface_name,
      assetTag: row.asset_tag,
      assetName: row.asset_name,
    }));
  }

  async insertAddress(
    client: PoolClient,
    input: {
      tenantId: string;
      interfaceId: string;
      address: string;
      isPrimary: boolean;
      createdBy: string;
      acknowledgedConflict: boolean;
    },
  ): Promise<AddressSummary> {
    const { rows } = await client.query<AddressRow>(
      `insert into interface_addresses
         (tenant_id, interface_id, address, is_primary, created_by, conflict_acknowledged_at)
       values ($1, $2, $3::inet, $4, $5, case when $6 then now() else null end)
       returning ${ADDRESS_COLUMNS}`,
      [input.tenantId, input.interfaceId, input.address, input.isPrimary, input.createdBy, input.acknowledgedConflict],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toAddress(row);
  }

  async updateAddress(
    client: PoolClient,
    input: { tenantId: string; addressId: string; address: string; isPrimary: boolean },
  ): Promise<AddressSummary | null> {
    const { rows } = await client.query<AddressRow>(
      `update interface_addresses set address = $3::inet, is_primary = $4
        where tenant_id = $1 and id = $2 returning ${ADDRESS_COLUMNS}`,
      [input.tenantId, input.addressId, input.address, input.isPrimary],
    );
    const row = rows[0];
    return row ? toAddress(row) : null;
  }
}
