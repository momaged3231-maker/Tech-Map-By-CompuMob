import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

export interface AuditRow {
  id: string;
  action: string;
  targetType: string;
  outcome: string;
  actorEmail: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface AlertRow {
  id: string;
  kind: string;
  detectedAt: Date;
  resolvedAt: Date | null;
  detail: Record<string, unknown>;
}

export interface DiscoveryRow {
  firstSeenAt: Date;
  lastSeenAt: Date;
  observationCount: number;
  state: string;
  deviceKey: string;
  vendor: string | null;
  name: string | null;
}

/**
 * Everything that has happened to one asset, from the three places that record it.
 *
 * The audit trail says what a person changed. The scan candidates say when the device was
 * first and last seen. The alerts say when it stopped answering and when it came back. None
 * of the three knows about the others, and this is where they are read together.
 */
@Injectable()
export class AssetHistoryRepository {
  async audit(
    client: PoolClient,
    tenantId: string,
    assetId: string,
    limit: number,
  ): Promise<AuditRow[]> {
    const { rows } = await client.query<{
      id: string;
      action: string;
      target_type: string;
      outcome: string;
      actor_email: string | null;
      metadata: Record<string, unknown>;
      created_at: Date;
    }>(
      `select a.id, a.action, a.target_type, a.outcome, u.email as actor_email, a.metadata, a.created_at
         from audit_events a
         left join users u on u.id = a.actor_user_id
        where a.tenant_id = $1
          and (
            (a.target_type = 'asset' and a.target_id = $2)
            -- An interface, an address or a stored login is audited against its own id, and
            -- names the asset it belongs to in the metadata. Both belong in this asset's story.
            or a.metadata->>'assetId' = ($2::uuid)::text
          )
        order by a.created_at desc
        limit $3`,
      [tenantId, assetId, limit],
    );

    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      targetType: row.target_type,
      outcome: row.outcome,
      actorEmail: row.actor_email,
      metadata: row.metadata ?? {},
      createdAt: row.created_at,
    }));
  }

  async alerts(client: PoolClient, tenantId: string, assetId: string): Promise<AlertRow[]> {
    const { rows } = await client.query<{
      id: string;
      kind: string;
      detected_at: Date;
      resolved_at: Date | null;
      detail: Record<string, unknown>;
    }>(
      `select id, kind, detected_at, resolved_at, detail
         from alerts
        where tenant_id = $1 and asset_id = $2
          and kind in ('device_down', 'device_back_up')
        order by detected_at desc
        limit 100`,
      [tenantId, assetId],
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      detectedAt: row.detected_at,
      resolvedAt: row.resolved_at,
      detail: row.detail ?? {},
    }));
  }

  /** The scan's view of this asset, if a person has linked a candidate to it. */
  async discovery(client: PoolClient, tenantId: string, assetId: string): Promise<DiscoveryRow[]> {
    const { rows } = await client.query<{
      first_seen_at: Date;
      last_seen_at: Date;
      observation_count: number;
      state: string;
      device_key: string;
      vendor: string | null;
      name: string | null;
    }>(
      `select first_seen_at, last_seen_at, observation_count, state, device_key, vendor, name
         from discovery_candidates
        where tenant_id = $1 and asset_id = $2
        order by last_seen_at desc`,
      [tenantId, assetId],
    );
    return rows.map((row) => ({
      firstSeenAt: row.first_seen_at,
      lastSeenAt: row.last_seen_at,
      observationCount: row.observation_count,
      state: row.state,
      deviceKey: row.device_key,
      vendor: row.vendor,
      name: row.name,
    }));
  }

  async assetExists(client: PoolClient, tenantId: string, assetId: string): Promise<boolean> {
    const { rows } = await client.query('select 1 from assets where tenant_id = $1 and id = $2', [
      tenantId,
      assetId,
    ]);
    return rows.length > 0;
  }
}
