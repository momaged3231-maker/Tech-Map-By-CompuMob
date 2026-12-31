import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

export type CommandKind =
  | 'scan'
  | 'report'
  | 'restart'
  | 'update'
  /** Rename a device the site's router knows. Payload: { deviceKey, mac, name }. */
  | 'device_rename'
  /** Change a wireless network's name and key. Payload: { deviceKey, ssid?, password?, interface? }. */
  | 'device_wifi';
export type CommandStatus = 'queued' | 'delivered' | 'succeeded' | 'failed' | 'expired';

export interface CommandRow {
  id: string;
  tenant_id: string;
  site_id: string;
  token_id: string;
  kind: CommandKind;
  payload: string;
  status: CommandStatus;
  created_by: string | null;
  created_at: Date;
  expires_at: Date;
  delivered_at: Date | null;
  finished_at: Date | null;
  result_code: string | null;
  result_message: string | null;
  attempts: number;
}

export interface ReportRow {
  id: string;
  tenant_id: string;
  site_id: string;
  token_id: string;
  command_id: string | null;
  kind: string;
  agent_version: string;
  summary: Record<string, unknown>;
  payload: Record<string, unknown>;
  byte_size: number;
  received_at: Date;
}

export interface ReleaseRow {
  id: string;
  version: string;
  download_url: string;
  sha256: string;
  notes: string | null;
  published_by: string | null;
  published_at: Date;
}

export interface SiteTokenRow {
  id: string;
  machine_name: string | null;
  agent_version: string | null;
  created_at: Date;
  last_seen_at: Date | null;
  expires_at: Date;
  revoked_at: Date | null;
}

/**
 * Every statement the control channel makes.
 *
 * The claim is the one that has to be exact: `for update skip locked` on a single row means
 * two polls a second apart cannot both be handed the same order, and a connector that died
 * after picking one up does not wedge the queue for the next one.
 */
@Injectable()
export class ConnectorControlRepository {
  async siteTokens(client: PoolClient, tenantId: string, siteId: string): Promise<SiteTokenRow[]> {
    const { rows } = await client.query<SiteTokenRow>(
      `select id, machine_name, agent_version, created_at, last_seen_at, expires_at, revoked_at
         from connector_tokens
        where tenant_id = $1 and site_id = $2
        order by created_at desc`,
      [tenantId, siteId],
    );
    return rows;
  }

  async readSigningKey(
    client: PoolClient,
    tokenId: string,
  ): Promise<{ value: string; sealed: boolean } | null> {
    const { rows } = await client.query<{ sealed_key: string; sealed: boolean }>(
      'select sealed_key, sealed from connector_command_keys where token_id = $1',
      [tokenId],
    );
    const row = rows[0];
    if (!row) return null;
    return { value: row.sealed_key, sealed: row.sealed };
  }

  /**
   * Writes the key only if the row has none yet. Two connectors enrolling the same token in
   * the same second cannot end up with two different keys: one write wins and the other call
   * re-reads the winner.
   */
  async claimSigningKey(
    client: PoolClient,
    input: { tokenId: string; tenantId: string; siteId: string; value: string; sealed: boolean },
  ): Promise<boolean> {
    const { rowCount } = await client.query(
      `insert into connector_command_keys (token_id, tenant_id, site_id, sealed_key, sealed)
       values ($1, $2, $3, $4, $5)
       on conflict (token_id) do nothing`,
      [input.tokenId, input.tenantId, input.siteId, input.value, input.sealed],
    );
    return (rowCount ?? 0) > 0;
  }

  async insertCommand(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      tokenId: string;
      kind: CommandKind;
      payload: string;
      createdBy: string | null;
      expiresAt: Date;
    },
  ): Promise<CommandRow> {
    const { rows } = await client.query<CommandRow>(
      `insert into connector_commands (tenant_id, site_id, token_id, kind, payload, created_by, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning *`,
      [input.tenantId, input.siteId, input.tokenId, input.kind, input.payload, input.createdBy, input.expiresAt],
    );
    const row = rows[0];
    if (!row) throw new Error('The command was not stored');
    return row;
  }

  async listCommands(client: PoolClient, tenantId: string, siteId: string, limit: number): Promise<CommandRow[]> {
    const { rows } = await client.query<CommandRow>(
      `select * from connector_commands
        where tenant_id = $1 and site_id = $2
        order by created_at desc
        limit $3`,
      [tenantId, siteId, limit],
    );
    return rows;
  }

  /** A command whose moment has passed is not pending any more, and says so. */
  async expireCommands(client: PoolClient, tenantId: string, tokenId: string): Promise<number> {
    const { rowCount } = await client.query(
      `update connector_commands
          set status = 'expired', finished_at = now(), result_code = 'EXPIRED',
              result_message = 'The connector did not pick this up before it expired'
        where tenant_id = $1 and token_id = $2 and status = 'queued' and expires_at <= now()`,
      [tenantId, tokenId],
    );
    return rowCount ?? 0;
  }

  async nextQueued(client: PoolClient, tenantId: string, tokenId: string): Promise<CommandRow | null> {
    const { rows } = await client.query<CommandRow>(
      `update connector_commands c
          set status = 'delivered', delivered_at = now(), attempts = c.attempts + 1
        where c.id = (
          select id from connector_commands
           where tenant_id = $1 and token_id = $2 and status = 'queued' and expires_at > now()
           order by created_at
           limit 1
           for update skip locked)
        returning c.*`,
      [tenantId, tokenId],
    );
    return rows[0] ?? null;
  }

  async finishCommand(
    client: PoolClient,
    tenantId: string,
    commandId: string,
    input: { status: 'succeeded' | 'failed'; code: string | null; message: string | null },
  ): Promise<CommandRow | null> {
    const { rows } = await client.query<CommandRow>(
      `update connector_commands
          set status = $3, finished_at = now(), result_code = $4, result_message = $5
        where tenant_id = $1 and id = $2 and status in ('queued', 'delivered')
        returning *`,
      [tenantId, commandId, input.status, input.code, input.message],
    );
    return rows[0] ?? null;
  }

  async commandById(client: PoolClient, tenantId: string, commandId: string): Promise<CommandRow | null> {
    const { rows } = await client.query<CommandRow>(
      'select * from connector_commands where tenant_id = $1 and id = $2',
      [tenantId, commandId],
    );
    return rows[0] ?? null;
  }

  async insertReport(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      tokenId: string;
      commandId: string | null;
      agentVersion: string;
      summary: Record<string, unknown>;
      payload: Record<string, unknown>;
      byteSize: number;
    },
  ): Promise<ReportRow> {
    const { rows } = await client.query<ReportRow>(
      `insert into connector_reports
         (tenant_id, site_id, token_id, command_id, kind, agent_version, summary, payload, byte_size)
       values ($1, $2, $3, $4, 'diagnostics', $5, $6, $7, $8)
       returning *`,
      [
        input.tenantId,
        input.siteId,
        input.tokenId,
        input.commandId,
        input.agentVersion,
        JSON.stringify(input.summary),
        JSON.stringify(input.payload),
        input.byteSize,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('The report was not stored');
    return row;
  }

  async listReports(
    client: PoolClient,
    tenantId: string,
    siteId: string,
    limit: number,
  ): Promise<Omit<ReportRow, 'payload'>[]> {
    const { rows } = await client.query<Omit<ReportRow, 'payload'>>(
      `select id, tenant_id, site_id, token_id, command_id, kind, agent_version, summary, byte_size, received_at
         from connector_reports
        where tenant_id = $1 and site_id = $2
        order by received_at desc
        limit $3`,
      [tenantId, siteId, limit],
    );
    return rows;
  }

  async readReport(client: PoolClient, tenantId: string, siteId: string, reportId: string): Promise<ReportRow | null> {
    const { rows } = await client.query<ReportRow>(
      `select * from connector_reports
        where tenant_id = $1 and site_id = $2 and id = $3`,
      [tenantId, siteId, reportId],
    );
    return rows[0] ?? null;
  }

  async insertRelease(
    client: PoolClient,
    input: {
      version: string;
      downloadUrl: string;
      sha256: string;
      notes: string | null;
      publishedBy: string;
      publishedTenantId: string;
    },
  ): Promise<ReleaseRow> {
    const { rows } = await client.query<ReleaseRow>(
      // A plain insert, not an upsert: `on conflict do update` needs UPDATE on the table and a
      // policy to match, and a published build is a fact that should not be silently rewritten.
      // Publishing the same version twice answers 409 instead.
      `insert into connector_releases (version, download_url, sha256, notes, published_by, published_tenant_id)
       values ($1, $2, $3, $4, $5, $6)
       returning id, version, download_url, sha256, notes, published_by, published_at`,
      [input.version, input.downloadUrl, input.sha256, input.notes, input.publishedBy, input.publishedTenantId],
    );
    const row = rows[0];
    if (!row) throw new Error('The release was not stored');
    return row;
  }

  async listReleases(client: PoolClient, limit: number): Promise<ReleaseRow[]> {
    const { rows } = await client.query<ReleaseRow>(
      `select id, version, download_url, sha256, notes, published_by, published_at
         from connector_releases
        order by published_at desc
        limit $1`,
      [limit],
    );
    return rows;
  }

  async findRelease(client: PoolClient, version: string): Promise<ReleaseRow | null> {
    const { rows } = await client.query<ReleaseRow>(
      `select id, version, download_url, sha256, notes, published_by, published_at
         from connector_releases
        where version = $1`,
      [version],
    );
    return rows[0] ?? null;
  }

  async latestRelease(client: PoolClient): Promise<ReleaseRow | null> {
    const { rows } = await client.query<ReleaseRow>(
      `select id, version, download_url, sha256, notes, published_by, published_at
         from connector_releases
        order by published_at desc
        limit 1`,
    );
    return rows[0] ?? null;
  }
}
