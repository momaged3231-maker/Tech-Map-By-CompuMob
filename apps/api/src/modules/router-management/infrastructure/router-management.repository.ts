import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

export type RouterCommandAction = 'info.get' | 'reboot' | 'wifi.set' | 'wifi.get';
export type RouterCommandStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'unsupported'
  | 'cancelled';

export interface RouterManagedDevice {
  id: string;
  siteId: string;
  deviceKey: string;
  address: string | null;
  macAddress: string | null;
  vendor: string | null;
  model: string | null;
  firmwareVersion: string | null;
  baseUrl: string | null;
  driver: string;
  capabilities: Record<string, boolean>;
  state: string;
}

export interface RouterCommand {
  id: string;
  deviceKey: string;
  idempotencyKey: string;
  action: RouterCommandAction;
  payload: Record<string, unknown>;
  status: RouterCommandStatus;
  requestedBy: string | null;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  result: Record<string, unknown> | null;
  error: string | null;
}

export interface RouterSchedule {
  id: string;
  deviceKey: string;
  action: 'reboot';
  cron: string;
  timezone: string;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RouterDeviceRow {
  id: string;
  site_id: string;
  device_key: string;
  address: string | null;
  mac_address: string | null;
  vendor: string | null;
  model: string | null;
  firmware_version: string | null;
  base_url: string | null;
  driver: string;
  capabilities: Record<string, boolean>;
  state: string;
}

interface RouterCommandRow {
  id: string;
  device_id: string;
  idempotency_key: string;
  action: string;
  payload: Record<string, unknown>;
  status: RouterCommandStatus;
  requested_by: string | null;
  requested_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
  result: Record<string, unknown> | null;
  error: string | null;
}

interface RouterScheduleRow {
  id: string;
  device_id: string;
  action: string;
  cron: string;
  timezone: string;
  enabled: boolean;
  last_run_at: Date | null;
  next_run_at: Date | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

function mapDevice(row: RouterDeviceRow): RouterManagedDevice {
  return {
    id: row.id,
    siteId: row.site_id,
    deviceKey: row.device_key,
    address: row.address,
    macAddress: row.mac_address,
    vendor: row.vendor,
    model: row.model,
    firmwareVersion: row.firmware_version,
    baseUrl: row.base_url,
    driver: row.driver,
    capabilities: row.capabilities ?? {},
    state: row.state,
  };
}

function mapCommand(row: RouterCommandRow): RouterCommand {
  return {
    id: row.id,
    deviceKey: row.device_id,
    idempotencyKey: row.idempotency_key,
    action: row.action as RouterCommandAction,
    payload: row.payload ?? {},
    status: row.status,
    requestedBy: row.requested_by,
    requestedAt: row.requested_at.toISOString(),
    startedAt: row.started_at ? row.started_at.toISOString() : null,
    finishedAt: row.finished_at ? row.finished_at.toISOString() : null,
    result: row.result ?? null,
    error: row.error,
  };
}

function mapSchedule(row: RouterScheduleRow): RouterSchedule {
  return {
    id: row.id,
    deviceKey: row.device_id,
    action: 'reboot',
    cron: row.cron,
    timezone: row.timezone,
    enabled: row.enabled,
    lastRunAt: row.last_run_at ? row.last_run_at.toISOString() : null,
    nextRunAt: row.next_run_at ? row.next_run_at.toISOString() : null,
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/**
 * The router management tables. Tenant scoping is the caller's job (withTenantContext),
 * like every other repository here.
 */
@Injectable()
export class RouterManagementRepository {
  async listDevices(client: PoolClient, tenantId: string, siteId: string): Promise<RouterManagedDevice[]> {
    const { rows } = await client.query<RouterDeviceRow>(
      `select id, site_id, device_key, address, mac_address, vendor, model, firmware_version, base_url, driver, capabilities, state
         from router_managed_devices
        where tenant_id = $1 and site_id = $2
        order by device_key`,
      [tenantId, siteId],
    );
    return rows.map(mapDevice);
  }

  async getDevice(client: PoolClient, tenantId: string, deviceId: string): Promise<RouterManagedDevice | null> {
    const { rows } = await client.query<RouterDeviceRow>(
      `select id, site_id, device_key, address, mac_address, vendor, model, firmware_version, base_url, driver, capabilities, state
         from router_managed_devices
        where tenant_id = $1 and id = $2`,
      [tenantId, deviceId],
    );
    return rows[0] ? mapDevice(rows[0]) : null;
  }

  async findCommandByIdempotencyKey(
    client: PoolClient,
    tenantId: string,
    idempotencyKey: string,
  ): Promise<RouterCommand | null> {
    const { rows } = await client.query<RouterCommandRow>(
      `select * from router_commands
        where tenant_id = $1 and idempotency_key = $2`,
      [tenantId, idempotencyKey],
    );
    return rows[0] ? mapCommand(rows[0]) : null;
  }

  async insertCommand(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      deviceId: string;
      idempotencyKey: string;
      action: RouterCommandAction;
      payload: Record<string, unknown>;
      requestedBy: string | null;
    },
  ): Promise<RouterCommand> {
    const { rows } = await client.query<RouterCommandRow>(
      `insert into router_commands
         (tenant_id, site_id, device_id, idempotency_key, action, payload, status, requested_by)
       values ($1, $2, $3, $4, $5, $6::jsonb, 'queued', $7)
       returning *`,
      [
        input.tenantId,
        input.siteId,
        input.deviceId,
        input.idempotencyKey,
        input.action,
        JSON.stringify(input.payload ?? {}),
        input.requestedBy,
      ],
    );
    if (!rows[0]) throw new Error('Insert returned no row');
    return mapCommand(rows[0]);
  }

  async listCommands(
    client: PoolClient,
    tenantId: string,
    siteId?: string,
    status?: string,
  ): Promise<RouterCommand[]> {
    let sql = `select * from router_commands
        where tenant_id = $1`;
    const params: unknown[] = [tenantId];
    if (siteId) {
      sql += ` and site_id = $2`;
      params.push(siteId);
    }
    if (status) {
      sql += ` and status = $${params.length + 1}`;
      params.push(status);
    }
    sql += ` order by requested_at desc`;
    const { rows } = await client.query<RouterCommandRow>(sql, params);
    return rows.map(mapCommand);
  }

  async getCommand(client: PoolClient, tenantId: string, commandId: string): Promise<RouterCommand | null> {
    const { rows } = await client.query<RouterCommandRow>(
      `select * from router_commands
        where tenant_id = $1 and id = $2`,
      [tenantId, commandId],
    );
    return rows[0] ? mapCommand(rows[0]) : null;
  }

  async listSchedules(client: PoolClient, tenantId: string, siteId?: string): Promise<RouterSchedule[]> {
    let sql = `select * from router_schedules
        where tenant_id = $1`;
    const params: unknown[] = [tenantId];
    if (siteId) {
      sql += ` and site_id = $2`;
      params.push(siteId);
    }
    sql += ` order by created_at`;
    const { rows } = await client.query<RouterScheduleRow>(sql, params);
    return rows.map(mapSchedule);
  }

  async insertSchedule(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      deviceId: string;
      cron: string;
      timezone?: string | undefined;
      enabled?: boolean | undefined;
      createdBy: string | null;
    },
  ): Promise<RouterSchedule> {
    const { rows } = await client.query<RouterScheduleRow>(
      `insert into router_schedules
         (tenant_id, site_id, device_id, action, cron, timezone, enabled, created_by)
       values ($1, $2, $3, 'reboot', $4, $5, $6, $7)
       returning *`,
      [
        input.tenantId,
        input.siteId,
        input.deviceId,
        input.cron,
        input.timezone ?? 'UTC',
        input.enabled ?? true,
        input.createdBy,
      ],
    );
    if (!rows[0]) throw new Error('Insert returned no row');
    return mapSchedule(rows[0]);
  }
}
