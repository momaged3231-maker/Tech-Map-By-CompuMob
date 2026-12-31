import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isIP } from 'node:net';
import type { PoolClient } from 'pg';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AlertsService } from '../../alerts/application/alerts.service';
import type { ConnectorContext } from '../auth/connector-auth.guard';
import {
  hashSecret,
  issueEnrollmentCode,
  issueSiteToken,
  normalizeEnrollmentCode,
} from './connector-secrets';
import {
  ConnectorRepository,
  type CandidateReview,
  type DeviceClaim,
  type ObservationInput,
} from '../infrastructure/connector.repository';

export const ENROLLMENT_CODE_HOURS = 24;
export const SITE_TOKEN_DAYS = 90;
export const MAX_OBSERVATIONS_PER_REQUEST = 500;

const CIDR = /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/;

const OBSERVATION_KINDS = new Set(['device', 'interface', 'neighbour']);

/**
 * The connector ingest, in one place.
 *
 * Two rules run through everything here:
 *
 *  - A credential decides the scope. Nothing in this service takes a tenant or a site
 *    from the request body: the token established both before the handler ran, so a
 *    connector cannot name another site even by accident.
 *  - A scan produces evidence, never inventory. Observations are appended, a candidate
 *    is upserted as the agent's claim about a device, and no statement in this service
 *    writes to the assets table. A field a person typed is therefore never overwritten
 *    by a device that answers SNMP.
 */
@Injectable()
export class ConnectorService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: ConnectorRepository,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly alerts: AlertsService,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  /**
   * Issuing a code places an agent on a site, so it belongs to an owner or an admin:
   * a technician or a viewer cannot do it, whatever their other permissions.
   */
  async issueEnrollmentCode(
    context: RequestContext,
    siteId: string,
  ): Promise<{ code: string; expiresAt: string; siteId: string }> {
    if (context.role !== 'tenant_owner' && context.role !== 'tenant_admin') {
      throw new ForbiddenException('Only an owner or an admin may issue an enrollment code');
    }
    assertCan(context.role, 'site', 'update');

    const { code, hash } = issueEnrollmentCode();
    const expiresAt = new Date(Date.now() + ENROLLMENT_CODE_HOURS * 60 * 60 * 1000);

    const created = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.insertEnrollmentCode(client, {
        tenantId: context.tenantId,
        siteId,
        codeHash: hash,
        createdBy: context.userId,
        expiresAt,
      }),
    );

    // The only time the code exists outside this function. It is not stored, so a lost
    // code means a new code, which is the intended cost of never storing a secret.
    return { code, expiresAt: created.expiresAt.toISOString(), siteId };
  }

  /**
   * The code is the only thing a fresh agent has, so this endpoint runs before any
   * tenant claim exists: the code resolves to a tenant and a site, and the token it
   * mints is scoped to them.
   */
  async enroll(
    input: { code: string; machineName: string; agentVersion: string; osVersion?: string | undefined },
    ip: string | null,
  ): Promise<{ siteId: string; siteName: string; token: string; tokenExpiresAt: string }> {
    const codeHash = hashSecret(normalizeEnrollmentCode(input.code));

    const resolved = await this.db.withUserContext({ sub: 'connector' }, (client: PoolClient) =>
      this.repository.resolveCode(client, codeHash),
    );
    if (!resolved) {
      throw new BadRequestException({ code: 'CODE_INVALID', message: 'That enrollment code is not recognised' });
    }
    if (resolved.used_at) {
      throw new ConflictException({ code: 'CODE_USED', message: 'That enrollment code has already been used' });
    }
    if (new Date(resolved.expires_at).getTime() <= Date.now()) {
      throw new BadRequestException({ code: 'CODE_INVALID', message: 'That enrollment code has expired' });
    }

    const token = issueSiteToken();
    const expiresAt = new Date(Date.now() + SITE_TOKEN_DAYS * 24 * 60 * 60 * 1000);

    return this.db.withTenantContext(
      { sub: 'connector', tenant_id: resolved.tenant_id, role: 'authenticated' },
      async (client) => {
        // Consumed in the same transaction that mints the token: a code cannot be
        // replayed, and a failure leaves it unused rather than half-spent.
        const consumed = await this.repository.consumeCode(client, resolved.code_id);
        if (!consumed) {
          throw new ConflictException({ code: 'CODE_USED', message: 'That enrollment code has already been used' });
        }

        const siteName = await this.repository.siteName(client, resolved.site_id);
        if (!siteName) throw new NotFoundException('Site not found');

        const created = await this.repository.insertToken(client, {
          tenantId: resolved.tenant_id,
          siteId: resolved.site_id,
          label: input.machineName,
          prefix: token.prefix,
          hash: token.hash,
          machineName: input.machineName,
          agentVersion: input.agentVersion,
          createdBy: null,
          expiresAt,
        });
        await this.repository.touchToken(client, created.id, ip);

        return {
          siteId: resolved.site_id,
          siteName,
          token: token.token,
          tokenExpiresAt: created.expiresAt.toISOString(),
        };
      },
    );
  }

  /** What the tenant has decided about discovery, as the panel and the handshake report it. */
  async connectorSettings(context: RequestContext): Promise<{ snmpV2cAllowed: boolean }> {
    assertCan(context.role, 'site', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.tenantConnectorSettings(client),
    );
  }

  /**
   * The switch itself. Owner or admin only, because turning SNMP on for a tenant is what
   * lets an agent speak to devices that answer it - and the default it is turned on from is
   * off.
   */
  async updateConnectorSettings(
    context: RequestContext,
    input: { snmpV2cAllowed: boolean },
  ): Promise<{ snmpV2cAllowed: boolean }> {
    requireOwnerOrAdmin(context, 'change the discovery settings');
    assertCan(context.role, 'site', 'update');

    const updated = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.setSnmpV2cAllowed(client, input.snmpV2cAllowed),
    );
    if (!updated) throw new NotFoundException('Tenant not found');

    return { snmpV2cAllowed: input.snmpV2cAllowed };
  }

  /**
   * Whether this site may be scanned, and since when.
   *
   * One line, as the product owner asked: the tick and the date it was ticked. The ranges come
   * with it because an agent that does not know what it may walk cannot walk anything.
   */
  async siteDiscovery(
    context: RequestContext,
    siteId: string,
  ): Promise<{ allowed: boolean; allowedAt: string | null; subnets: string[] }> {
    assertCan(context.role, 'site', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.siteDiscovery(client, siteId),
    );
    if (!found) throw new NotFoundException('Site not found');
    return {
      allowed: found.allowedAt !== null,
      allowedAt: found.allowedAt ? found.allowedAt.toISOString() : null,
      subnets: found.subnets,
    };
  }

  /**
   * The tick itself. Owner or admin, because allowing a scan is the client decision and not
   * something a technician grants on their behalf. Turning it off clears the date and the
   * ranges in the same statement, so there is no half-on state.
   */
  async setSiteDiscovery(
    context: RequestContext,
    siteId: string,
    input: { allowed: boolean; subnets?: string[] | undefined },
  ): Promise<{ allowed: boolean; allowedAt: string | null; subnets: string[] }> {
    requireOwnerOrAdmin(context, 'allow or stop scanning a site');
    assertCan(context.role, 'site', 'update');

    const subnets = (input.subnets ?? []).map((range) => range.trim()).filter((range) => range.length > 0);
    const invalid = subnets.filter((range) => !CIDR.test(range));
    if (invalid.length > 0) {
      throw new BadRequestException(`Not a CIDR: ${invalid.join(', ')}`);
    }
    if (input.allowed && subnets.length === 0) {
      throw new BadRequestException('Allowing a scan needs at least one range');
    }

    const updated = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.setSiteDiscovery(client, {
        siteId,
        allowed: input.allowed,
        subnets: subnets.length > 0 ? subnets : null,
      }),
    );
    if (!updated) throw new NotFoundException('Site not found');

    return this.siteDiscovery(context, siteId);
  }

  /**
   * The first call of every loop. It tells the agent where it is, when its token expires,
   * whether this tenant has allowed SNMP v2c, and what consent it may scan under.
   *
   * Consent is null until the consent record exists (it is the next piece of this work). The
   * agent treats null consent as "do not scan", which is the correct behaviour for a site
   * nobody has agreed to let us walk - and it means this endpoint can ship before the
   * consent table without ever permitting a scan.
   */
  async handshake(connector: ConnectorContext): Promise<{
    apiVersion: number;
    serverTime: string;
    site: { id: string; name: string; tenantName: string };
    tokenExpiresAt: string | null;
    snmpV2cAllowed: boolean;
    consent: {
      id: string;
      grantedBy: string;
      grantedAt: string;
      expiresAt: string | null;
      subnets: string[];
    } | null;
    scanRequested: boolean;
  }> {
    const result = await this.db.withTenantContext(
      { sub: 'connector', tenant_id: connector.tenantId, role: 'authenticated' },
      async (client) => {
        const site = await this.repository.siteContext(client, connector.siteId);
        const expiresAt = await this.repository.tokenExpiry(client, connector.tokenId);
        const discovery = await this.repository.siteDiscovery(client, connector.siteId);
        await this.repository.touchToken(client, connector.tokenId, null);
        return { site, expiresAt, discovery };
      },
    );

    if (!result.site) throw new NotFoundException('Site not found');

    return {
      apiVersion: 1,
      serverTime: new Date().toISOString(),
      site: {
        id: connector.siteId,
        name: result.site.siteName,
        tenantName: result.site.tenantName,
      },
      tokenExpiresAt: result.expiresAt ? new Date(result.expiresAt).toISOString() : null,
      snmpV2cAllowed: result.site.snmpV2cAllowed,
      // No expiry any more: the client either allowed this site or did not, and turning it off
      // is the revocation. There is no person to name, which is why grantedBy is empty.
      consent:
        result.discovery && result.discovery.allowedAt
          ? {
              id: connector.siteId,
              grantedBy: '',
              grantedAt: result.discovery.allowedAt.toISOString(),
              expiresAt: null,
              subnets: result.discovery.subnets,
            }
          : null,
      scanRequested: false,
    };
  }

  /** The agent's own state, once every fifteen minutes, so the panel can show it. */
  /**
   * What the connector last reported, for the screen a technician already opens.
   *
   * A connector that has been failing for hours used to look exactly like one that is
   * healthy, because nothing served its own report back. This does, with the sentence the
   * agent sent and the time we received it, so "stale" is visible as a fact.
   */
  async connectorState(
    context: RequestContext,
    siteId: string,
  ): Promise<{
    lastHeartbeat: {
      state: string;
      spoolDepth: number;
      oldestSpooledAt: string | null;
      lastRunAt: string | null;
      lastErrorCode: string | null;
      lastErrorMessage: string | null;
      lastRunKey: string | null;
      devicesIdentified: number | null;
      agentVersion: string;
      receivedAt: string;
    } | null;
    lastError: { code: string | null; message: string | null; recordedAt: string } | null;
    connector: {
      machineName: string | null;
      agentVersion: string | null;
      lastSeenAt: string | null;
      enrolledAt: string;
      tokenExpiresAt: string;
      revoked: boolean;
    } | null;
  }> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const token = await this.repository.latestSiteToken(client, context.tenantId, siteId);
      const connector = token
        ? {
            machineName: token.machineName,
            agentVersion: token.agentVersion,
            lastSeenAt: token.lastSeenAt ? token.lastSeenAt.toISOString() : null,
            enrolledAt: token.enrolledAt.toISOString(),
            tokenExpiresAt: token.expiresAt.toISOString(),
            revoked: token.revokedAt !== null,
          }
        : null;
      const beat = await this.repository.latestHeartbeat(client, context.tenantId, siteId);
      if (!beat) return { lastHeartbeat: null, lastError: null, connector };
      const error = await this.repository.latestError(client, context.tenantId, siteId);
      return {
        connector,
        lastHeartbeat: {
          state: beat.state,
          spoolDepth: beat.spoolDepth,
          oldestSpooledAt: beat.oldestSpooledAt ? beat.oldestSpooledAt.toISOString() : null,
          lastRunAt: beat.lastRunAt ? beat.lastRunAt.toISOString() : null,
          lastErrorCode: beat.lastErrorCode,
          lastErrorMessage: beat.lastErrorMessage,
          // What the last completed scan was and what it found: the pair that answers "is it
          // scanning" without waiting for a run to land.
          lastRunKey: beat.lastRunKey,
          devicesIdentified: beat.devicesIdentified,
          agentVersion: beat.agentVersion,
          receivedAt: beat.receivedAt.toISOString(),
        },
        lastError: error
          ? { code: error.code, message: error.message, recordedAt: error.recordedAt.toISOString() }
          : null,
      };
    });
  }

  async heartbeat(
    connector: ConnectorContext,
    input: {
      state: string;
      spoolDepth?: number | undefined;
      oldestSpooledAt?: string | null | undefined;
      lastRunAt?: string | null | undefined;
      lastErrorCode?: string | null | undefined;
      lastErrorMessage?: string | null | undefined;
      lastRunKey?: string | null | undefined;
      devicesIdentified?: number | null | undefined;
      agentVersion: string;
    },
  ): Promise<{ scanRequested: boolean; rotateNow: boolean }> {
    await this.db.withTenantContext(
      { sub: 'connector', tenant_id: connector.tenantId, role: 'authenticated' },
      async (client) => {
        await this.repository.insertHeartbeat(client, {
          tenantId: connector.tenantId,
          siteId: connector.siteId,
          tokenId: connector.tokenId,
          state: input.state,
          spoolDepth: input.spoolDepth ?? 0,
          oldestSpooledAt: input.oldestSpooledAt ?? null,
          lastRunAt: input.lastRunAt ?? null,
          lastErrorCode: input.lastErrorCode ?? null,
          lastErrorMessage: input.lastErrorMessage ?? null,
          lastRunKey: input.lastRunKey ?? null,
          devicesIdentified: input.devicesIdentified ?? null,
          agentVersion: input.agentVersion,
        });
        await this.repository.touchToken(client, connector.tokenId, null);
      },
    );

    // Neither is asked for yet: a scan is still driven by the loop's own interval, and
    // rotation is its own piece. The fields exist because the agent reads them, and a field
    // that always says "no" is better than a field that is missing when it starts saying yes.
    return { scanRequested: false, rotateNow: false };
  }

  /** Idempotent on the agent's own run id: a retry returns the same run, not a second. */
  async startRun(
    connector: ConnectorContext,
    input: {
      runId: string;
      startedAt: string;
      finishedAt?: string | null;
      agentVersion: string;
      subnets?: string[];
      stats?: Record<string, unknown>;
      gaps?: unknown[];
    },
  ): Promise<{ runId: string; duplicate: boolean }> {
    const startedAt = new Date(input.startedAt);
    if (Number.isNaN(startedAt.getTime())) {
      throw new BadRequestException('startedAt must be an ISO timestamp');
    }

    const result = await this.db.withTenantContext(
      { sub: 'connector', tenant_id: connector.tenantId, role: 'authenticated' },
      async (client) => {
        // The gate is here as well as in the handshake, because the tick can be removed
        // between the two: a run that arrives after it was taken away must be refused rather
        // than recorded as if it had been permitted.
        const discovery = await this.repository.siteDiscovery(client, connector.siteId);
        if (!discovery || discovery.allowedAt === null) {
          throw new ConflictException({
            code: 'CONSENT_EXPIRED',
            message: 'This site is not allowed to be scanned',
          });
        }
        return this.repository.insertRun(client, {
          tenantId: connector.tenantId,
          siteId: connector.siteId,
          tokenId: connector.tokenId,
          runKey: input.runId,
          startedAt: startedAt.toISOString(),
          finishedAt: input.finishedAt ? new Date(input.finishedAt).toISOString() : null,
          agentVersion: input.agentVersion,
          subnets: input.subnets ?? [],
          stats: input.stats ?? {},
          gaps: input.gaps ?? [],
        });
      },
    );

    return { runId: result.id, duplicate: !result.created };
  }

  /**
   * The batch. Observations are appended once per (run, observation key); a batch sent
   * twice accepts nothing the second time and says so, and the device claims are
   * upserted so the same switch seen by the next run updates one candidate row.
   */
  async recordObservations(
    connector: ConnectorContext,
    runKey: string,
    batch: { batchId?: string; observations: unknown[] },
  ): Promise<{ accepted: number; rejected: number; rejectedKeys: string[]; candidateIds: string[] }> {
    if (!Array.isArray(batch.observations)) {
      throw new BadRequestException('observations must be an array');
    }
    if (batch.observations.length > MAX_OBSERVATIONS_PER_REQUEST) {
      throw new BadRequestException(
        `At most ${MAX_OBSERVATIONS_PER_REQUEST} observations per request`,
      );
    }

    const { accepted, rejected, rejectedKeys } = splitObservations(batch.observations);

    return this.db.withTenantContext(
      { sub: 'connector', tenant_id: connector.tenantId, role: 'authenticated' },
      async (client) => {
        const run = await this.repository.findRunByKey(client, connector.siteId, runKey);
        if (!run) throw new NotFoundException('Run not found for this site');

        const inserted = await this.repository.insertObservations(client, {
          tenantId: connector.tenantId,
          siteId: connector.siteId,
          runId: run.id,
          observations: accepted,
        });

        const candidateIds = await this.repository.upsertCandidates(client, {
          tenantId: connector.tenantId,
          siteId: connector.siteId,
          runId: run.id,
          claims: accepted
            .filter((observation) => observation.kind === 'device')
            .map((observation) => toDeviceClaim(observation)),
        });

        // The scan has landed, so the site's alerts are decided now, in this transaction:
        // either the batch is stored and the alerts it implies exist, or neither happened.
        // Latency is the scan interval, which the screen says out loud.
        await this.alerts.evaluateAfterScan(client, {
          tenantId: connector.tenantId,
          siteId: connector.siteId,
          runId: run.id,
        });

        return {
          accepted: inserted.length,
          rejected,
          rejectedKeys,
          candidateIds,
        };
      },
    );
  }
  /**
   * What a scan found on this site that nobody has reviewed.
   *
   * Reading is asset:read, the same permission that lets someone look at the assets these
   * candidates would become.
   */
  async listUnreviewedCandidates(context: RequestContext, siteId: string): Promise<CandidateReview[]> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listUnreviewedCandidates(client, context.tenantId, siteId),
    );
  }

  /**
   * Turns "we saw something" into "we know this", and records who decided.
   *
   * Either an existing asset is named, or one is created from the candidate. Both run in the
   * same transaction as the audit event, so a candidate can never be marked reviewed without
   * the record of who did it. Writing is asset:write - documentation is the record the customer
   * relies on, and accepting a scan into it is not a technician's call.
   */
  async acceptCandidate(
    context: RequestContext,
    candidateId: string,
    input: {
      assetId?: string | null;
      createAsset?: { name: string; assetTag?: string | null } | null;
      note?: string | null;
    },
  ): Promise<{ assetId: string }> {
    assertCan(context.role, 'asset', 'update');

    const linkTo = input.assetId?.trim() || null;
    const create = input.createAsset ?? null;
    if (create && !create.name?.trim()) {
      throw new BadRequestException('A new asset needs a name.');
    }
    if ((linkTo === null) === (create === null)) {
      throw new BadRequestException(
        'Name an existing asset, or give a name for a new one - not both, not neither.',
      );
    }

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const note = input.note?.trim() || null;

      let assetId: string | null = null;
      if (create) {
        assetId = await this.repository.createAssetFromCandidate(client, {
          tenantId: context.tenantId,
          candidateId,
          userId: context.userId,
          name: create.name.trim(),
          assetTag: create.assetTag?.trim() || null,
          note,
        });
      } else if (linkTo) {
        const linked = await this.repository.linkCandidate(client, {
          tenantId: context.tenantId,
          candidateId,
          assetId: linkTo,
          userId: context.userId,
          note,
        });
        assetId = linked ? linkTo : null;
      }

      if (!assetId) {
        throw new NotFoundException(
          'That candidate is not waiting for review, or the asset is not in the same tenant and site.',
        );
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: create ? 'discovery.candidate.accepted_as_new_asset' : 'discovery.candidate.linked',
        targetType: 'discovery_candidate',
        targetId: candidateId,
        requestId: context.requestId,
        metadata: { assetId },
      });

      return { assetId };
    });
  }

  /** Sets a candidate aside. It stops appearing for review and nothing is documented. */
  async ignoreCandidate(context: RequestContext, candidateId: string, note: string | null): Promise<void> {
    assertCan(context.role, 'asset', 'update');

    await this.db.withTenantContext(claimsFor(context), async (client) => {
      const ignored = await this.repository.ignoreCandidate(client, {
        tenantId: context.tenantId,
        candidateId,
        userId: context.userId,
        note: note?.trim() || null,
      });
      if (!ignored) throw new NotFoundException('That candidate is not waiting for review.');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'discovery.candidate.ignored',
        targetType: 'discovery_candidate',
        targetId: candidateId,
        requestId: context.requestId,
      });
    });
  }

}

/** Splits a batch into what the server can use and what it cannot, without guessing. */
export function splitObservations(raw: unknown[]): {
  accepted: ObservationInput[];
  rejected: number;
  rejectedKeys: string[];
} {
  const accepted: ObservationInput[] = [];
  const rejectedKeys: string[] = [];

  for (const item of raw) {
    const observation = item as Partial<ObservationInput> | null;
    const key = typeof observation?.observationKey === 'string' ? observation.observationKey : '';
    const kind = typeof observation?.kind === 'string' ? observation.kind : '';
    const deviceKey = typeof observation?.deviceKey === 'string' ? observation.deviceKey : '';
    const observedAt = typeof observation?.observedAt === 'string' ? observation.observedAt : '';
    const fields = observation?.fields;

    const usable =
      key.length > 0 &&
      OBSERVATION_KINDS.has(kind) &&
      deviceKey.length > 0 &&
      observedAt.length > 0 &&
      !Number.isNaN(new Date(observedAt).getTime()) &&
      fields !== null &&
      typeof fields === 'object' &&
      !Array.isArray(fields);

    if (!usable) {
      rejectedKeys.push(key || '(missing observationKey)');
      continue;
    }

    accepted.push({
      observationKey: key,
      kind: kind as ObservationInput['kind'],
      deviceKey,
      observedAt: new Date(observedAt).toISOString(),
      source:
        observation?.source && typeof observation.source === 'object' && !Array.isArray(observation.source)
          ? (observation.source as Record<string, unknown>)
          : {},
      fields: fields as Record<string, unknown>,
    });
  }

  return { accepted, rejected: rejectedKeys.length, rejectedKeys };
}

/** A consent and an enrollment code are both the owner's decision, not a technician's. */
function requireOwnerOrAdmin(context: RequestContext, action: string): void {
  if (context.role !== 'tenant_owner' && context.role !== 'tenant_admin') {
    throw new ForbiddenException(`Only an owner or an admin may ${action}`);
  }
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;

/** The agent's claim about a device, taken only from fields it actually sent. */
export function toDeviceClaim(observation: ObservationInput): DeviceClaim {
  const fields = observation.fields;
  const mac = observation.deviceKey.startsWith('mac:')
    ? observation.deviceKey.slice(4)
    : text(fields.mac);

  const address = text(observation.source.address);

  return {
    deviceKey: observation.deviceKey,
    assetTag: text(fields.assetTag),
    serialNumber: text(fields.chassisSerial) ?? text(fields.serialNumber),
    macAddress: mac,
    sysName: text(fields.sysName),
    sysDescr: text(fields.sysDescr),
    vendor: text(fields.vendor),
    model: text(fields.model),
    name: text(fields.name),
    evidence: text(fields.evidence),
    // last_address is an inet column. An mDNS SRV host or any other name is not an
    // address, and passing it through used to fail the whole observation batch with a
    // Postgres cast error rather than costing that one claim its address.
    address: address && isIP(address) !== 0 ? address : null,
  };
}
