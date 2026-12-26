import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AlertKind, NewDevice, ObservedDevice, OpenAlert, ScanRun, WatchedDevice } from '../alert-rules';

export interface AlertView {
  id: string;
  kind: AlertKind;
  siteId: string;
  siteName: string;
  assetId: string | null;
  assetTag: string | null;
  assetName: string | null;
  candidateId: string | null;
  /** What the scan called it. Null when the scan got no name out of the device. */
  candidateName: string | null;
  candidateVendor: string | null;
  candidateAddress: string | null;
  detectedAt: string;
  resolvedAt: string | null;
  detail: Record<string, unknown>;
}

export interface AlertListFilters {
  siteId: string | null;
  status: 'open' | 'resolved' | 'all';
  limit: number;
}

export interface NewAlert {
  tenantId: string;
  siteId: string;
  kind: AlertKind;
  assetId: string | null;
  candidateId: string | null;
  runId: string | null;
  detectedAt: string;
  detail: Record<string, unknown>;
}

/**
 * Reads and writes for alerts. Every method takes the caller's client, so the evaluation
 * runs inside the same transaction as the scan batch that triggered it: either the scan is
 * stored and the alerts it implies exist, or neither happened.
 */
@Injectable()
export class AlertRepository {
  async newestRun(client: PoolClient, tenantId: string, siteId: string): Promise<ScanRun | null> {
    const { rows } = await client.query<{ id: string; started_at: Date }>(
      `select id, started_at
         from discovery_runs
        where tenant_id = $1 and site_id = $2
        order by started_at desc
        limit 1`,
      [tenantId, siteId],
    );
    const row = rows[0];
    return row ? { id: row.id, startedAt: row.started_at.toISOString() } : null;
  }

  async recentRuns(client: PoolClient, tenantId: string, siteId: string, limit: number): Promise<ScanRun[]> {
    const { rows } = await client.query<{ id: string; started_at: Date }>(
      `select id, started_at
         from discovery_runs
        where tenant_id = $1 and site_id = $2
        order by started_at desc
        limit $3`,
      [tenantId, siteId, limit],
    );
    return rows.map((row) => ({ id: row.id, startedAt: row.started_at.toISOString() }));
  }

  /**
   * The devices worth watching: an active asset a person has linked to something a scan saw.
   * Planned and retired assets are excluded here rather than in the rule, so no evaluation
   * can accidentally start watching a device that was never installed or has been taken out.
   */
  async watchedDevices(client: PoolClient, tenantId: string, siteId: string): Promise<WatchedDevice[]> {
    const { rows } = await client.query<{
      asset_id: string;
      asset_tag: string;
      name: string;
      device_keys: string[];
    }>(
      `select a.id as asset_id, a.asset_tag, a.name, array_agg(distinct c.device_key) as device_keys
         from assets a
         join discovery_candidates c
           on c.asset_id = a.id and c.tenant_id = a.tenant_id
        where a.tenant_id = $1 and a.site_id = $2 and a.status = 'active'
        group by a.id, a.asset_tag, a.name`,
      [tenantId, siteId],
    );
    return rows.map((row) => ({
      assetId: row.asset_id,
      assetTag: row.asset_tag,
      name: row.name,
      deviceKeys: row.device_keys ?? [],
    }));
  }

  async observedDevices(
    client: PoolClient,
    tenantId: string,
    siteId: string,
    runIds: string[],
  ): Promise<ObservedDevice[]> {
    if (runIds.length === 0) return [];
    const { rows } = await client.query<{ run_id: string; device_key: string }>(
      `select run_id, device_key
         from discovery_observations
        where tenant_id = $1 and site_id = $2 and kind = 'device' and run_id = any($3::uuid[])`,
      [tenantId, siteId, runIds],
    );
    return rows.map((row) => ({ runId: row.run_id, deviceKey: row.device_key }));
  }

  async openAlerts(client: PoolClient, tenantId: string, siteId: string): Promise<OpenAlert[]> {
    const { rows } = await client.query<{
      id: string;
      kind: AlertKind;
      asset_id: string | null;
      candidate_id: string | null;
    }>(
      `select id, kind, asset_id, candidate_id
         from alerts
        where tenant_id = $1 and site_id = $2 and resolved_at is null`,
      [tenantId, siteId],
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      assetId: row.asset_id,
      candidateId: row.candidate_id,
    }));
  }

  /** Candidates the newest scan saw that nobody has linked or ignored. */
  async newDevices(
    client: PoolClient,
    tenantId: string,
    siteId: string,
    runId: string,
  ): Promise<NewDevice[]> {
    const { rows } = await client.query<{
      id: string;
      device_key: string;
      vendor: string | null;
      name: string | null;
      address: string | null;
      first_seen_at: Date;
    }>(
      `select id, device_key, vendor, name, host(last_address) as address, first_seen_at
         from discovery_candidates
        where tenant_id = $1 and site_id = $2 and last_run_id = $3
          and asset_id is null and state = 'unreviewed'`,
      [tenantId, siteId, runId],
    );
    return rows.map((row) => ({
      candidateId: row.id,
      deviceKey: row.device_key,
      vendor: row.vendor,
      name: row.name,
      address: row.address,
      firstSeenAt: row.first_seen_at.toISOString(),
    }));
  }

  /** Which of these candidates a person has since linked or ignored. */
  async reviewedCandidates(
    client: PoolClient,
    tenantId: string,
    candidateIds: string[],
  ): Promise<string[]> {
    if (candidateIds.length === 0) return [];
    const { rows } = await client.query<{ id: string }>(
      `select id
         from discovery_candidates
        where tenant_id = $1 and id = any($2::uuid[])
          and (asset_id is not null or state <> 'unreviewed')`,
      [tenantId, candidateIds],
    );
    return rows.map((row) => row.id);
  }

  /** The partial unique index makes this a no-op when the alert is already open. */
  async insert(client: PoolClient, alert: NewAlert): Promise<string | null> {
    const { rows } = await client.query<{ id: string }>(
      `insert into alerts (tenant_id, site_id, kind, asset_id, candidate_id, run_id, detected_at, detail)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       on conflict do nothing
       returning id`,
      [
        alert.tenantId,
        alert.siteId,
        alert.kind,
        alert.assetId,
        alert.candidateId,
        alert.runId,
        alert.detectedAt,
        JSON.stringify(alert.detail),
      ],
    );
    return rows[0]?.id ?? null;
  }

  async resolve(
    client: PoolClient,
    tenantId: string,
    alertId: string,
    at: string,
    detail: Record<string, unknown>,
  ): Promise<boolean> {
    const { rowCount } = await client.query(
      `update alerts
          set resolved_at = $3,
              detail = detail || $4::jsonb
        where tenant_id = $1 and id = $2 and resolved_at is null`,
      [tenantId, alertId, at, JSON.stringify(detail)],
    );
    return (rowCount ?? 0) > 0;
  }

  async list(client: PoolClient, tenantId: string, filters: AlertListFilters): Promise<AlertView[]> {
    const { rows } = await client.query<{
      id: string;
      kind: AlertKind;
      site_id: string;
      site_name: string;
      asset_id: string | null;
      asset_tag: string | null;
      asset_name: string | null;
      candidate_id: string | null;
      candidate_name: string | null;
      candidate_vendor: string | null;
      candidate_address: string | null;
      detected_at: Date;
      resolved_at: Date | null;
      detail: Record<string, unknown>;
    }>(
      `select al.id, al.kind, al.site_id, s.name as site_name,
              al.asset_id, a.asset_tag, a.name as asset_name,
              al.candidate_id, c.name as candidate_name, c.vendor as candidate_vendor,
              host(c.last_address) as candidate_address,
              al.detected_at, al.resolved_at, al.detail
         from alerts al
         join sites s on s.id = al.site_id and s.tenant_id = al.tenant_id
         left join assets a on a.id = al.asset_id
         left join discovery_candidates c on c.id = al.candidate_id
        where al.tenant_id = $1
          and ($2::uuid is null or al.site_id = $2)
          and (
            $3::text = 'all'
            or ($3::text = 'open' and al.resolved_at is null)
            or ($3::text = 'resolved' and al.resolved_at is not null)
          )
        order by al.resolved_at nulls first, al.detected_at desc
        limit $4`,
      [tenantId, filters.siteId, filters.status, filters.limit],
    );

    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      siteId: row.site_id,
      siteName: row.site_name,
      assetId: row.asset_id,
      assetTag: row.asset_tag,
      assetName: row.asset_name,
      candidateId: row.candidate_id,
      candidateName: row.candidate_name,
      candidateVendor: row.candidate_vendor,
      candidateAddress: row.candidate_address,
      detectedAt: row.detected_at.toISOString(),
      resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
      detail: row.detail ?? {},
    }));
  }
}
