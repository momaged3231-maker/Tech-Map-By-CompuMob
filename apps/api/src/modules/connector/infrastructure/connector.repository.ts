import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

/** A candidate as the review screen needs it: what was seen, and what it probably is. */
export interface CandidateReview {
  id: string;
  deviceKey: string;
  seen: {
    assetTag: string | null;
    serialNumber: string | null;
    macAddress: string | null;
    sysName: string | null;
    sysDescr: string | null;
    vendor: string | null;
    model: string | null;
    /** The name the device gave itself, when a probe got one. */
    name: string | null;
    /** Every value the ladder found with where it came from, as one line. */
    evidence: string | null;
    lastAddress: string | null;
    firstSeenAt: string;
    lastSeenAt: string;
    observationCount: number;
  };
  suggestion: {
    assetId: string;
    reason: string;
    documented: { assetTag: string | null; name: string | null; serialNumber: string | null };
  } | null;
}

interface CandidateReviewRow {
  id: string;
  device_key: string;
  asset_tag: string | null;
  serial_number: string | null;
  mac_address: string | null;
  sys_name: string | null;
  sys_descr: string | null;
  vendor: string | null;
  model: string | null;
  name: string | null;
  evidence: string | null;
  last_address: string | null;
  first_seen_at: Date;
  last_seen_at: Date;
  observation_count: number;
  suggested_asset_id: string | null;
  suggested_reason: string | null;
  documented_tag: string | null;
  documented_name: string | null;
  documented_serial: string | null;
}

export interface ResolvedTokenRow {
  token_id: string;
  tenant_id: string;
  site_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

export interface ResolvedCodeRow {
  code_id: string;
  tenant_id: string;
  site_id: string;
  expires_at: Date;
  used_at: Date | null;
}

export interface ObservationInput {
  observationKey: string;
  kind: 'device' | 'interface' | 'neighbour';
  deviceKey: string;
  observedAt: string;
  source: Record<string, unknown>;
  fields: Record<string, unknown>;
}

export interface DeviceClaim {
  deviceKey: string;
  assetTag: string | null;
  serialNumber: string | null;
  macAddress: string | null;
  sysName: string | null;
  sysDescr: string | null;
  vendor: string | null;
  model: string | null;
  /** The name the device gave itself. Null when no probe got one. */
  name: string | null;
  /** The evidence line the agent sent: each value with the probe that produced it. */
  evidence: string | null;
  address: string | null;
}

/**
 * Every statement the connector ingest makes.
 *
 * Two of them run before a tenant claim exists - resolving the token and resolving the
 * enrollment code - and both go through the narrow SECURITY DEFINER functions the
 * migration defines. Everything else runs inside the tenant context, so row-level
 * security applies exactly as it does to a user's request.
 */
@Injectable()
export class ConnectorRepository {
  async resolveToken(client: PoolClient, tokenHash: string): Promise<ResolvedTokenRow | null> {
    const { rows } = await client.query<ResolvedTokenRow>('select * from resolve_connector_token($1)', [
      tokenHash,
    ]);
    return rows[0] ?? null;
  }

  async resolveCode(client: PoolClient, codeHash: string): Promise<ResolvedCodeRow | null> {
    const { rows } = await client.query<ResolvedCodeRow>('select * from resolve_enrollment_code($1)', [
      codeHash,
    ]);
    return rows[0] ?? null;
  }

  async touchToken(client: PoolClient, tokenId: string, ip: string | null): Promise<void> {
    await client.query(
      'update connector_tokens set last_seen_at = now(), last_seen_ip = $2 where id = $1',
      [tokenId, ip],
    );
  }

  async insertEnrollmentCode(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      codeHash: string;
      createdBy: string;
      expiresAt: Date;
    },
  ): Promise<{ id: string; expiresAt: Date }> {
    const { rows } = await client.query<{ id: string; expires_at: Date }>(
      `insert into connector_enrollment_codes (tenant_id, site_id, code_hash, created_by, expires_at)
       values ($1, $2, $3, $4, $5) returning id, expires_at`,
      [input.tenantId, input.siteId, input.codeHash, input.createdBy, input.expiresAt],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return { id: row.id, expiresAt: row.expires_at };
  }

  /** Consumes the code. Returns false when another request got there first. */
  async consumeCode(client: PoolClient, codeId: string): Promise<boolean> {
    const { rowCount } = await client.query(
      'update connector_enrollment_codes set used_at = now() where id = $1 and used_at is null',
      [codeId],
    );
    return (rowCount ?? 0) === 1;
  }

  async insertToken(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      label: string;
      prefix: string;
      hash: string;
      machineName: string | null;
      agentVersion: string | null;
      createdBy: string | null;
      expiresAt: Date;
    },
  ): Promise<{ id: string; expiresAt: Date }> {
    const { rows } = await client.query<{ id: string; expires_at: Date }>(
      `insert into connector_tokens
         (tenant_id, site_id, label, token_prefix, token_hash, machine_name, agent_version, created_by, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, expires_at`,
      [
        input.tenantId,
        input.siteId,
        input.label,
        input.prefix,
        input.hash,
        input.machineName,
        input.agentVersion,
        input.createdBy,
        input.expiresAt,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return { id: row.id, expiresAt: row.expires_at };
  }

  /** What the agent is told about where it is: the site, its tenant, and whether v2c is on. */
  async siteContext(
    client: PoolClient,
    siteId: string,
  ): Promise<{ siteName: string; tenantName: string; snmpV2cAllowed: boolean } | null> {
    const { rows } = await client.query<{ site_name: string; tenant_name: string; snmp_v2c_allowed: boolean }>(
      `select s.name as site_name, t.name as tenant_name, t.snmp_v2c_allowed
         from sites s
         join tenants t on t.id = s.tenant_id
        where s.id = $1`,
      [siteId],
    );
    const row = rows[0];
    return row
      ? { siteName: row.site_name, tenantName: row.tenant_name, snmpV2cAllowed: row.snmp_v2c_allowed }
      : null;
  }

  /**
   * The permission, as the site carries it: allowed at a moment, and the ranges that came with
   * it. Null allowed_at means the site has never been allowed, which is the same answer as a
   * refusal and needs no second table.
   */
  async siteDiscovery(
    client: PoolClient,
    siteId: string,
  ): Promise<{ allowedAt: Date | null; subnets: string[] } | null> {
    const { rows } = await client.query<{
      discovery_allowed_at: Date | null;
      discovery_subnets: string[];
    }>(
      'select discovery_allowed_at, discovery_subnets from sites where id = $1',
      [siteId],
    );
    const row = rows[0];
    return row ? { allowedAt: row.discovery_allowed_at, subnets: row.discovery_subnets ?? [] } : null;
  }

  /** Turning the permission on records when; turning it off clears the date and the ranges. */
  async setSiteDiscovery(
    client: PoolClient,
    input: { siteId: string; allowed: boolean; subnets: string[] | null },
  ): Promise<boolean> {
    const { rowCount } = await client.query(
      `update sites
          set discovery_allowed_at = case when $2 then now() else null end,
              discovery_subnets = case when $2 then coalesce($3::text[], discovery_subnets) else '{}'::text[] end
        where id = $1`,
      [input.siteId, input.allowed, input.subnets],
    );
    return (rowCount ?? 0) === 1;
  }

  /** D7 lives on the tenant row: allowed, and off until an admin turns it on. */
  async tenantConnectorSettings(client: PoolClient): Promise<{ snmpV2cAllowed: boolean }> {
    const { rows } = await client.query<{ snmp_v2c_allowed: boolean }>(
      'select snmp_v2c_allowed from tenants where id = current_tenant_id()',
    );
    return { snmpV2cAllowed: rows[0]?.snmp_v2c_allowed ?? false };
  }

  async setSnmpV2cAllowed(client: PoolClient, allowed: boolean): Promise<boolean> {
    const { rowCount } = await client.query(
      'update tenants set snmp_v2c_allowed = $1 where id = current_tenant_id()',
      [allowed],
    );
    return (rowCount ?? 0) === 1;
  }

  async tokenExpiry(client: PoolClient, tokenId: string): Promise<Date | null> {
    const { rows } = await client.query<{ expires_at: Date }>(
      'select expires_at from connector_tokens where id = $1',
      [tokenId],
    );
    return rows[0]?.expires_at ?? null;
  }

  /**
   * The last failure we hold for this site, whenever it happened.
   *
   * The newest heartbeat is often written before the thing it complains about clears, so the
   * newest beat can carry no reason while an older one carries the whole story. An empty reason
   * beside a failure state is worse than no reason, so the panel reads this too.
   */
  async latestError(
    client: PoolClient,
    tenantId: string,
    siteId: string,
  ): Promise<{ code: string | null; message: string | null; recordedAt: Date } | null> {
    const { rows } = await client.query<{
      last_error_code: string | null;
      last_error_message: string | null;
      received_at: Date;
    }>(
      `select last_error_code, last_error_message, received_at
         from connector_heartbeats
        where tenant_id = $1 and site_id = $2
          and (last_error_message is not null or last_error_code is not null)
        order by received_at desc
        limit 1`,
      [tenantId, siteId],
    );
    const row = rows[0];
    if (!row) return null;
    return { code: row.last_error_code, message: row.last_error_message, recordedAt: row.received_at };
  }

  /**
   * What the agent last told us about this site, or null if it never has.
   *
   * The connector writes a heartbeat every few minutes and nothing read them back, so the
   * one place a failing send could have been seen was a log file on the machine that was
   * failing. This is the read side of that write.
   */
  /**
   * The credential a site's connector reports under: which machine, which build, and when it
   * was last seen. The heartbeat says what the agent is doing; this says which agent it is.
   */
  async latestSiteToken(
    client: PoolClient,
    tenantId: string,
    siteId: string,
  ): Promise<{
    id: string;
    machineName: string | null;
    agentVersion: string | null;
    lastSeenAt: Date | null;
    enrolledAt: Date;
    expiresAt: Date;
    revokedAt: Date | null;
  } | null> {
    const { rows } = await client.query<{
      id: string;
      machine_name: string | null;
      agent_version: string | null;
      last_seen_at: Date | null;
      created_at: Date;
      expires_at: Date;
      revoked_at: Date | null;
    }>(
      `select id, machine_name, agent_version, last_seen_at, created_at, expires_at, revoked_at
         from connector_tokens
        where tenant_id = $1 and site_id = $2
        order by created_at desc
        limit 1`,
      [tenantId, siteId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      machineName: row.machine_name,
      agentVersion: row.agent_version,
      lastSeenAt: row.last_seen_at,
      enrolledAt: row.created_at,
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at,
    };
  }

  async latestHeartbeat(
    client: PoolClient,
    tenantId: string,
    siteId: string,
  ): Promise<{
    state: string;
    spoolDepth: number;
    oldestSpooledAt: Date | null;
    lastRunAt: Date | null;
    lastErrorCode: string | null;
    lastErrorMessage: string | null;
    lastRunKey: string | null;
    devicesIdentified: number | null;
    agentVersion: string;
    receivedAt: Date;
  } | null> {
    const { rows } = await client.query<{
      state: string;
      spool_depth: number;
      oldest_spooled_at: Date | null;
      last_run_at: Date | null;
      last_error_code: string | null;
      last_error_message: string | null;
      last_run_key: string | null;
      devices_identified: number | null;
      agent_version: string;
      received_at: Date;
    }>(
      `select state, spool_depth, oldest_spooled_at, last_run_at, last_error_code, last_error_message,
              last_run_key, devices_identified, agent_version, received_at
         from connector_heartbeats
        where tenant_id = $1 and site_id = $2
        order by received_at desc
        limit 1`,
      [tenantId, siteId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      state: row.state,
      spoolDepth: row.spool_depth,
      oldestSpooledAt: row.oldest_spooled_at,
      lastRunAt: row.last_run_at,
      lastErrorCode: row.last_error_code,
      lastErrorMessage: row.last_error_message,
      lastRunKey: row.last_run_key,
      devicesIdentified: row.devices_identified,
      agentVersion: row.agent_version,
      receivedAt: row.received_at,
    };
  }

  async insertHeartbeat(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      tokenId: string;
      state: string;
      spoolDepth: number;
      oldestSpooledAt: string | null;
      lastRunAt: string | null;
      lastErrorCode: string | null;
      lastErrorMessage: string | null;
      lastRunKey: string | null;
      devicesIdentified: number | null;
      agentVersion: string;
    },
  ): Promise<void> {
    await client.query(
      `insert into connector_heartbeats
         (tenant_id, site_id, token_id, state, spool_depth, oldest_spooled_at, last_run_at,
          last_error_code, last_error_message, agent_version, last_run_key, devices_identified)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        input.tenantId,
        input.siteId,
        input.tokenId,
        input.state,
        input.spoolDepth,
        input.oldestSpooledAt,
        input.lastRunAt,
        input.lastErrorCode,
        input.lastErrorMessage,
        input.agentVersion,
        input.lastRunKey,
        input.devicesIdentified,
      ],
    );
  }

  /**
   * What a scan found that nobody has reviewed, newest evidence first.
   *
   * The suggestion is a heuristic and it says which rule fired: a serial number, an asset tag,
   * or a MAC address on one of the asset's interfaces. A name that merely looks similar is not
   * offered, because a wrong suggestion that says "same serial" is arguable and a wrong one that
   * says "similar name" is noise. The documented side of the match comes back with it, so the
   * screen can show where the scan and the record disagree instead of hiding it.
   */
  async listUnreviewedCandidates(
    client: PoolClient,
    tenantId: string,
    siteId: string,
  ): Promise<CandidateReview[]> {
    const { rows } = await client.query<CandidateReviewRow>(
      `select c.id, c.device_key, c.asset_tag, c.serial_number, c.mac_address, c.sys_name, c.sys_descr,
              c.vendor, c.model, c.name, c.evidence, host(c.last_address) as last_address,
              c.first_seen_at, c.last_seen_at, c.observation_count,
              s.asset_id as suggested_asset_id, s.reason as suggested_reason,
              a.asset_tag as documented_tag, a.name as documented_name,
              a.serial_number as documented_serial
         from discovery_candidates c
         left join lateral (
           select x.asset_id, x.reason
             from (
               select a2.id as asset_id, 'serial number' as reason, 1 as rank
                 from assets a2
                where a2.tenant_id = c.tenant_id and a2.site_id = c.site_id
                  and c.serial_number is not null
                  and lower(a2.serial_number) = lower(c.serial_number)
               union all
               select a3.id, 'asset tag', 2
                 from assets a3
                where a3.tenant_id = c.tenant_id and a3.site_id = c.site_id
                  and c.asset_tag is not null
                  and lower(a3.asset_tag) = lower(c.asset_tag)
               union all
               select a4.id, 'MAC address', 3
                 from network_interfaces i
                 join assets a4 on a4.id = i.asset_id and a4.tenant_id = i.tenant_id
                where i.tenant_id = c.tenant_id and a4.site_id = c.site_id
                  and c.mac_address is not null
                  and lower(i.mac_address) = lower(c.mac_address)
             ) x
            order by x.rank
            limit 1
         ) s on true
         left join assets a on a.id = s.asset_id
        where c.tenant_id = $1 and c.site_id = $2 and c.state = 'unreviewed'
        order by c.last_seen_at desc
        limit 200`,
      [tenantId, siteId],
    );

    return rows.map((row) => ({
      id: row.id,
      deviceKey: row.device_key,
      seen: {
        assetTag: row.asset_tag,
        serialNumber: row.serial_number,
        macAddress: row.mac_address,
        sysName: row.sys_name,
        sysDescr: row.sys_descr,
        vendor: row.vendor,
        model: row.model,
        name: row.name,
        evidence: row.evidence,
        lastAddress: row.last_address,
        firstSeenAt: row.first_seen_at.toISOString(),
        lastSeenAt: row.last_seen_at.toISOString(),
        observationCount: row.observation_count,
      },
      suggestion: row.suggested_asset_id
        ? {
            assetId: row.suggested_asset_id,
            reason: row.suggested_reason ?? '',
            documented: {
              assetTag: row.documented_tag,
              name: row.documented_name,
              serialNumber: row.documented_serial,
            },
          }
        : null,
    }));
  }

  /** Links a candidate to an asset of the same tenant and site, once. */
  async linkCandidate(
    client: PoolClient,
    input: { tenantId: string; candidateId: string; assetId: string; userId: string; note: string | null },
  ): Promise<boolean> {
    const { rowCount } = await client.query(
      `update discovery_candidates c
          set state = 'linked', asset_id = $3, decided_by = $4, decided_at = now(), decision_note = $5
        where c.tenant_id = $1 and c.id = $2 and c.state = 'unreviewed'
          and exists (
            select 1 from assets a
             where a.id = $3 and a.tenant_id = c.tenant_id and a.site_id = c.site_id
          )`,
      [input.tenantId, input.candidateId, input.assetId, input.userId, input.note],
    );
    return rowCount === 1;
  }

  /**
   * Creates an asset from a candidate and links the two, in the caller's transaction.
   *
   * The asset is recorded with provenance 'observed': it came from a scan and a person
   * accepted it, which is a different thing from something someone typed.
   */
  async createAssetFromCandidate(
    client: PoolClient,
    input: {
      tenantId: string;
      candidateId: string;
      userId: string;
      name: string;
      assetTag: string | null;
      note: string | null;
    },
  ): Promise<string | null> {
    // The write goes through a database function that runs with its owner's
    // privileges. It has to: the provenance guard refuses any row that is not
    // "documented" from the app's own role, and an accepted scan is "observed" by
    // definition. The guard stays as it is; this is the one sanctioned path, and the
    // function writes the asset, its interface, its address and the link back to the
    // candidate in one transaction, so either all of it lands or none of it does.
    const candidate = await client.query<{
      sys_name: string | null;
      sys_descr: string | null;
      vendor: string | null;
      model: string | null;
    }>(
      `select sys_name, sys_descr, vendor, model
         from discovery_candidates
        where tenant_id = $1 and id = $2 and state = 'unreviewed'`,
      [input.tenantId, input.candidateId],
    );
    const row = candidate.rows[0];
    if (!row) return null;

    // The type is set only where the evidence says what the device is: a camera that
    // answers as one, a switch that answers as one. A MAC prefix is a vendor, not a
    // type, so it is never used here.
    const described = `${row.sys_descr ?? ''} ${row.sys_name ?? ''}`.toLowerCase();
    const category =
      /network video recorder|\bnvr\b/.test(described) ? 'nvr'
      : /camera/.test(described) ? 'camera'
      : /firewall/.test(described) ? 'firewall'
      : /access point|wireless access/.test(described) ? 'access_point'
      : /\bswitch\b/.test(described) ? 'switch'
      : /\brouter\b/.test(described) ? 'router'
      : 'other';

    const { rows } = await client.query<{ asset_id: string | null }>(
      'select accept_discovery_candidate($1, $2, $3, $4, $5, $6, $7) as asset_id',
      [input.tenantId, input.candidateId, input.userId, input.name, input.assetTag, category, input.note],
    );
    return rows[0]?.asset_id ?? null;
  }

  /** Sets a candidate aside without pretending it is documented. */
  async ignoreCandidate(
    client: PoolClient,
    input: { tenantId: string; candidateId: string; userId: string; note: string | null },
  ): Promise<boolean> {
    const { rowCount } = await client.query(
      `update discovery_candidates
          set state = 'ignored', decided_by = $3, decided_at = now(), decision_note = $4
        where tenant_id = $1 and id = $2 and state = 'unreviewed'`,
      [input.tenantId, input.candidateId, input.userId, input.note],
    );
    return rowCount === 1;
  }

  async siteName(client: PoolClient, siteId: string): Promise<string | null> {
    const { rows } = await client.query<{ name: string }>('select name from sites where id = $1', [siteId]);
    return rows[0]?.name ?? null;
  }

  /**
   * One row per (site, agent run id). A retry settles on the existing row instead of
   * creating a second run, which is what makes the agent's retry loop safe.
   */
  async insertRun(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      tokenId: string;
      runKey: string;
      startedAt: string;
      finishedAt: string | null;
      agentVersion: string;
      subnets: string[];
      stats: Record<string, unknown>;
      gaps: unknown[];
    },
  ): Promise<{ id: string; created: boolean }> {
    const { rows } = await client.query<{ id: string }>(
      `insert into discovery_runs
         (tenant_id, site_id, token_id, run_key, started_at, finished_at, agent_version, subnets, stats, gaps)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)
       on conflict (site_id, run_key) do nothing
       returning id`,
      [
        input.tenantId,
        input.siteId,
        input.tokenId,
        input.runKey,
        input.startedAt,
        input.finishedAt,
        input.agentVersion,
        input.subnets,
        JSON.stringify(input.stats),
        JSON.stringify(input.gaps),
      ],
    );
    const inserted = rows[0];
    if (inserted) return { id: inserted.id, created: true };

    const existing = await client.query<{ id: string }>(
      'select id from discovery_runs where site_id = $1 and run_key = $2',
      [input.siteId, input.runKey],
    );
    const row = existing.rows[0];
    if (!row) throw new Error('Run insert conflicted but no row was found');
    return { id: row.id, created: false };
  }

  async findRunByKey(client: PoolClient, siteId: string, runKey: string): Promise<{ id: string } | null> {
    const { rows } = await client.query<{ id: string }>(
      'select id from discovery_runs where site_id = $1 and run_key = $2',
      [siteId, runKey],
    );
    return rows[0] ?? null;
  }

  /** Appends the batch; returns the keys that were new, so a retry reports 0 accepted. */
  async insertObservations(
    client: PoolClient,
    input: { tenantId: string; siteId: string; runId: string; observations: ObservationInput[] },
  ): Promise<string[]> {
    if (input.observations.length === 0) return [];
    const keys = input.observations.map((observation) => observation.observationKey);
    const tenants = input.observations.map(() => input.tenantId);
    const sites = input.observations.map(() => input.siteId);
    const runs = input.observations.map(() => input.runId);
    const kinds = input.observations.map((observation) => observation.kind);
    const deviceKeys = input.observations.map((observation) => observation.deviceKey);
    const observedAt = input.observations.map((observation) => observation.observedAt);
    const sources = input.observations.map((observation) => JSON.stringify(observation.source));
    const fields = input.observations.map((observation) => JSON.stringify(observation.fields));

    const { rows } = await client.query<{ observation_key: string }>(
      `insert into discovery_observations
         (tenant_id, site_id, run_id, observation_key, kind, device_key, observed_at, source, fields)
       select * from unnest(
         $1::uuid[], $2::uuid[], $3::uuid[], $4::text[], $5::text[], $6::text[],
         $7::timestamptz[], $8::jsonb[], $9::jsonb[]
       )
       on conflict (run_id, observation_key) do nothing
       returning observation_key`,
      [tenants, sites, runs, keys, kinds, deviceKeys, observedAt, sources, fields],
    );
    return rows.map((row) => row.observation_key);
  }

  /**
   * The device as the agent claims it. An upsert on (site, device_key): the second run
   * that sees the same switch updates this row rather than adding another one.
   */
  async upsertCandidates(
    client: PoolClient,
    input: { tenantId: string; siteId: string; runId: string; claims: DeviceClaim[] },
  ): Promise<string[]> {
    if (input.claims.length === 0) return [];
    const ids: string[] = [];
    for (const claim of input.claims) {
      const { rows } = await client.query<{ id: string }>(
        `insert into discovery_candidates
           (tenant_id, site_id, device_key, asset_tag, serial_number, mac_address, sys_name, sys_descr,
            vendor, model, name, evidence, last_address, last_seen_at, observation_count, last_run_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now(), 1, $14)
         on conflict (site_id, device_key) do update set
           asset_tag = coalesce(excluded.asset_tag, discovery_candidates.asset_tag),
           serial_number = coalesce(excluded.serial_number, discovery_candidates.serial_number),
           mac_address = coalesce(excluded.mac_address, discovery_candidates.mac_address),
           sys_name = coalesce(excluded.sys_name, discovery_candidates.sys_name),
           sys_descr = coalesce(excluded.sys_descr, discovery_candidates.sys_descr),
           vendor = coalesce(excluded.vendor, discovery_candidates.vendor),
           model = coalesce(excluded.model, discovery_candidates.model),
           name = coalesce(excluded.name, discovery_candidates.name),
           evidence = coalesce(excluded.evidence, discovery_candidates.evidence),
           last_address = coalesce(excluded.last_address, discovery_candidates.last_address),
           last_seen_at = now(),
           observation_count = discovery_candidates.observation_count + 1,
           last_run_id = excluded.last_run_id
         returning id`,
        [
          input.tenantId,
          input.siteId,
          claim.deviceKey,
          claim.assetTag,
          claim.serialNumber,
          claim.macAddress,
          claim.sysName,
          claim.sysDescr,
          claim.vendor,
          claim.model,
          claim.name,
          claim.evidence,
          claim.address,
          input.runId,
        ],
      );
      const row = rows[0];
      if (row) ids.push(row.id);
    }
    return ids;
  }
}
