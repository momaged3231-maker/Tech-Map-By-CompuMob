import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

export type RemoteSessionStatus = 'open' | 'ended' | 'expired';

export interface RemoteSession {
  id: string;
  tenantId: string;
  assetId: string | null;
  siteId: string | null;
  openedBy: string;
  meshNodeId: string | null;
  status: RemoteSessionStatus;
  startedAt: string;
  expiresAt: string;
  endedAt: string | null;
  endedReason: string | null;
}

export interface TenantWorkspaceRow {
  /** The company's name, as the device group in MeshCentral is named after it. */
  tenantName: string;
  /** The group and account stored last time, if provisioning has run for this company. */
  workspace: { meshId: string; username: string } | null;
}

export interface AssetForRemote {
  id: string;
  name: string;
  siteId: string;
  meshNodeId: string | null;
}

interface RemoteSessionRow {
  id: string;
  tenant_id: string;
  asset_id: string | null;
  site_id: string | null;
  opened_by: string;
  mesh_node_id: string | null;
  status: RemoteSessionStatus;
  started_at: Date;
  expires_at: Date;
  ended_at: Date | null;
  ended_reason: string | null;
}

function toSession(row: RemoteSessionRow): RemoteSession {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    assetId: row.asset_id,
    siteId: row.site_id,
    openedBy: row.opened_by,
    meshNodeId: row.mesh_node_id,
    status: row.status,
    startedAt: row.started_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    endedAt: row.ended_at?.toISOString() ?? null,
    endedReason: row.ended_reason,
  };
}

const SELECT = `select id, tenant_id, asset_id, site_id, opened_by, mesh_node_id, status,
                       started_at, expires_at, ended_at, ended_reason
                  from remote_sessions`;

/**
 * Reads and writes remote_sessions.
 *
 * Every statement names the tenant, even though row level security would also refuse a
 * foreign row: the two together are what stop a mistake in one of them from becoming a way
 * into another company's network.
 */
@Injectable()
export class RemoteDesktopRepository {
  /** The asset, if it belongs to this tenant. Null is a 404, not a permission problem. */
  async findAsset(client: PoolClient, tenantId: string, assetId: string): Promise<AssetForRemote | null> {
    const result = await client.query<{ id: string; name: string; site_id: string; mesh_node_id: string | null }>(
      `select id, name, site_id, mesh_node_id
         from assets
        where id = $1 and tenant_id = $2`,
      [assetId, tenantId],
    );
    const row = result.rows[0];
    return row ? { id: row.id, name: row.name, siteId: row.site_id, meshNodeId: row.mesh_node_id } : null;
  }

  /**
   * The company's row and its MeshCentral group, if it has one. Null means the tenant row itself
   * is missing, which the service treats as "nothing to provision against" rather than as an
   * error: the session insert will refuse the row anyway.
   */
  async tenantWorkspace(client: PoolClient, tenantId: string): Promise<TenantWorkspaceRow | null> {
    const result = await client.query<{
      name: string;
      meshcentral_mesh_id: string | null;
      meshcentral_username: string | null;
    }>(
      `select name, meshcentral_mesh_id, meshcentral_username
         from tenants
        where id = $1`,
      [tenantId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      tenantName: row.name,
      workspace:
        row.meshcentral_mesh_id && row.meshcentral_username
          ? { meshId: row.meshcentral_mesh_id, username: row.meshcentral_username }
          : null,
    };
  }

  /** Records the company's group and account, so the next session does not provision again. */
  async saveTenantWorkspace(
    client: PoolClient,
    tenantId: string,
    workspace: { meshId: string; username: string },
  ): Promise<void> {
    await client.query(
      `update tenants
          set meshcentral_mesh_id = $2, meshcentral_username = $3
        where id = $1`,
      [tenantId, workspace.meshId, workspace.username],
    );
  }

  async insert(
    client: PoolClient,
    input: {
      tenantId: string;
      assetId: string | null;
      siteId: string | null;
      openedBy: string;
      meshNodeId: string | null;
      expiresAt: Date;
    },
  ): Promise<RemoteSession> {
    const result = await client.query<RemoteSessionRow>(
      `insert into remote_sessions
         (tenant_id, asset_id, site_id, opened_by, mesh_node_id, expires_at)
       values ($1, $2, $3, $4, $5, $6)
       returning id, tenant_id, asset_id, site_id, opened_by, mesh_node_id, status,
                 started_at, expires_at, ended_at, ended_reason`,
      [input.tenantId, input.assetId, input.siteId, input.openedBy, input.meshNodeId, input.expiresAt],
    );
    const row = result.rows[0];
    if (!row) throw new Error('remote_sessions insert returned no row');
    return toSession(row);
  }

  async find(client: PoolClient, tenantId: string, sessionId: string): Promise<RemoteSession | null> {
    const result = await client.query<RemoteSessionRow>(`${SELECT} where id = $1 and tenant_id = $2`, [
      sessionId,
      tenantId,
    ]);
    const row = result.rows[0];
    return row ? toSession(row) : null;
  }

  /**
   * Closes an open session. A session that is already closed answers null, which the service
   * reports as "already ended" rather than as a second, later end time.
   */
  async end(
    client: PoolClient,
    tenantId: string,
    sessionId: string,
    status: 'ended' | 'expired',
    reason: string | null,
  ): Promise<RemoteSession | null> {
    const result = await client.query<RemoteSessionRow>(
      `update remote_sessions
          set status = $3, ended_at = now(), ended_reason = $4
        where id = $1 and tenant_id = $2 and status = 'open'
        returning id, tenant_id, asset_id, site_id, opened_by, mesh_node_id, status,
                  started_at, expires_at, ended_at, ended_reason`,
      [sessionId, tenantId, status, reason],
    );
    const row = result.rows[0];
    return row ? toSession(row) : null;
  }
}
