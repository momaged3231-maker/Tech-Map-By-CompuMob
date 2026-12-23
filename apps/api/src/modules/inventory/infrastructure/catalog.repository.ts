import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { DeviceModelSummary, ManufacturerSummary } from '@techmap/contracts';

@Injectable()
export class CatalogRepository {
  async listManufacturers(client: PoolClient, tenantId: string): Promise<ManufacturerSummary[]> {
    const { rows } = await client.query<{ id: string; name: string; created_at: Date }>(
      'select id, name, created_at from manufacturers where tenant_id = $1 order by lower(name)',
      [tenantId],
    );
    return rows.map((row) => ({ id: row.id, name: row.name, createdAt: row.created_at.toISOString() }));
  }

  async insertManufacturer(
    client: PoolClient,
    input: { tenantId: string; name: string; createdBy: string },
  ): Promise<ManufacturerSummary> {
    const { rows } = await client.query<{ id: string; name: string; created_at: Date }>(
      'insert into manufacturers (tenant_id, name, created_by) values ($1, $2, $3) returning id, name, created_at',
      [input.tenantId, input.name, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return { id: row.id, name: row.name, createdAt: row.created_at.toISOString() };
  }

  async listDeviceModels(
    client: PoolClient,
    tenantId: string,
    manufacturerId?: string,
  ): Promise<DeviceModelSummary[]> {
    const { rows } = await client.query<{ id: string; manufacturer_id: string; name: string; created_at: Date }>(
      `select id, manufacturer_id, name, created_at from device_models
        where tenant_id = $1 and ($2::uuid is null or manufacturer_id = $2::uuid)
        order by lower(name)`,
      [tenantId, manufacturerId ?? null],
    );
    return rows.map((row) => ({
      id: row.id,
      manufacturerId: row.manufacturer_id,
      name: row.name,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async insertDeviceModel(
    client: PoolClient,
    input: { tenantId: string; manufacturerId: string; name: string; createdBy: string },
  ): Promise<DeviceModelSummary> {
    const { rows } = await client.query<{ id: string; manufacturer_id: string; name: string; created_at: Date }>(
      `insert into device_models (tenant_id, manufacturer_id, name, created_by)
       values ($1, $2, $3, $4) returning id, manufacturer_id, name, created_at`,
      [input.tenantId, input.manufacturerId, input.name, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return { id: row.id, manufacturerId: row.manufacturer_id, name: row.name, createdAt: row.created_at.toISOString() };
  }
}
