import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AddressSummary, InterfaceKind, InterfaceSummary, Provenance } from '@techmap/contracts';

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
  async listInterfaces(client: PoolClient, tenantId: string, assetId: string): Promise<InterfaceSummary[]> {
    const { rows } = await client.query<InterfaceRow>(
      `select ${INTERFACE_COLUMNS} from network_interfaces
        where tenant_id = $1 and asset_id = $2 order by name`,
      [tenantId, assetId],
    );
    return rows.map(toInterface);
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

  async listAddresses(client: PoolClient, tenantId: string, interfaceId: string): Promise<AddressSummary[]> {
    const { rows } = await client.query<AddressRow>(
      `select ${ADDRESS_COLUMNS} from interface_addresses
        where tenant_id = $1 and interface_id = $2 order by address`,
      [tenantId, interfaceId],
    );
    return rows.map(toAddress);
  }

  async findAddress(client: PoolClient, tenantId: string, addressId: string): Promise<AddressSummary | null> {
    const { rows } = await client.query<AddressRow>(
      `select ${ADDRESS_COLUMNS} from interface_addresses where tenant_id = $1 and id = $2`,
      [tenantId, addressId],
    );
    const row = rows[0];
    return row ? toAddress(row) : null;
  }

  async insertAddress(
    client: PoolClient,
    input: { tenantId: string; interfaceId: string; address: string; isPrimary: boolean; createdBy: string },
  ): Promise<AddressSummary> {
    const { rows } = await client.query<AddressRow>(
      `insert into interface_addresses (tenant_id, interface_id, address, is_primary, created_by)
       values ($1, $2, $3::inet, $4, $5) returning ${ADDRESS_COLUMNS}`,
      [input.tenantId, input.interfaceId, input.address, input.isPrimary, input.createdBy],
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
