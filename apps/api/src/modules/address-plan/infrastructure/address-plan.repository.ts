import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { RecordedAddress } from '../../network/application/address-plan';

export interface PlanSegment {
  id: string;
  networkId: string;
  name: string;
  cidr: string;
  gateway: string | null;
}

/**
 * Two reads: the segment, and every address anyone has recorded inside it.
 *
 * The addresses come from `interface_addresses`, which is documentation: an address here
 * means "this interface is configured with it", not "something answered". That is why the
 * plan says used and not up.
 */
@Injectable()
export class AddressPlanRepository {
  async segment(client: PoolClient, tenantId: string, segmentId: string): Promise<PlanSegment | null> {
    const { rows } = await client.query<{
      id: string;
      network_id: string;
      name: string;
      cidr: string;
      gateway: string | null;
    }>(
      `select id, network_id, name, text(cidr) as cidr, host(gateway) as gateway
         from network_segments
        where tenant_id = $1 and id = $2`,
      [tenantId, segmentId],
    );
    const row = rows[0];
    return row
      ? { id: row.id, networkId: row.network_id, name: row.name, cidr: row.cidr, gateway: row.gateway }
      : null;
  }

  async recorded(client: PoolClient, tenantId: string, segment: PlanSegment): Promise<RecordedAddress[]> {
    const { rows } = await client.query<{
      address: string;
      interface_id: string;
      interface_name: string;
      asset_id: string;
      asset_tag: string;
      asset_name: string;
      acknowledged_at: Date | null;
    }>(
      `select host(a.address) as address, a.interface_id, i.name as interface_name,
              i.asset_id, ast.asset_tag, ast.name as asset_name, a.conflict_acknowledged_at as acknowledged_at
         from interface_addresses a
         join network_interfaces i on i.id = a.interface_id and i.tenant_id = a.tenant_id
         join assets ast on ast.id = i.asset_id and ast.tenant_id = i.tenant_id
        where a.tenant_id = $1 and a.address << $2::cidr
        order by a.address`,
      [tenantId, segment.cidr],
    );

    return rows.map((row) => ({
      address: row.address,
      claim: {
        interfaceId: row.interface_id,
        interfaceName: row.interface_name,
        assetId: row.asset_id,
        assetTag: row.asset_tag,
        assetName: row.asset_name,
        acknowledgedAt: row.acknowledged_at ? row.acknowledged_at.toISOString() : null,
      },
    }));
  }
}
