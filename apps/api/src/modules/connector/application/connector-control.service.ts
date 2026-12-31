import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { loadApiEnv } from '../../../config/env';
import { UnitOfWork } from '../../../database/unit-of-work';
import { parseKeyring, type CredentialKeyring } from '../../credentials/credential-crypto';
import type { ConnectorContext } from '../auth/connector-auth.guard';
import {
  canonicalCommand,
  issueSigningKey,
  openSigningKey,
  sealSigningKey,
  signCommand,
} from './connector-signing';
import {
  ConnectorControlRepository,
  type CommandKind,
  type CommandRow,
  type CommandStatus,
  type ReleaseRow,
  type ReportRow,
} from '../infrastructure/connector-control.repository';

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

/** A scan asked for on Friday is still worth running on Monday morning. */
const COMMAND_HOURS = 6;
/** An update waits longer, because the machine it is meant for is often the one that is off. */
const UPDATE_HOURS = 24;

/** A diagnostic bundle is text: a few log lines, two small JSON files, a version list. */
export const MAX_REPORT_BYTES = 262_144;

export interface CommandView {
  id: string;
  kind: CommandKind;
  status: CommandStatus;
  payload: Record<string, unknown>;
  createdBy: string | null;
  createdAt: string;
  expiresAt: string;
  deliveredAt: string | null;
  finishedAt: string | null;
  resultCode: string | null;
  resultMessage: string | null;
  attempts: number;
}

export interface ReleaseView {
  id: string;
  version: string;
  downloadUrl: string;
  sha256: string;
  notes: string | null;
  publishedAt: string;
}

export interface ReportSummaryView {
  id: string;
  kind: string;
  agentVersion: string;
  byteSize: number;
  receivedAt: string;
  summary: Record<string, unknown>;
}

/**
 * The control channel, both ends of it.
 *
 * Two rules run through the whole file:
 *
 *  - An order is a person's decision. Only an owner or an admin may queue one, because an
 *    order can install a build or restart a service on a customer's machine.
 *  - The order is signed, and the signature covers the exact bytes the agent receives. The
 *    agent refuses anything it cannot verify, so the check that matters is on the far side.
 */
@Injectable()
export class ConnectorControlService {
  private ring: CredentialKeyring | null = null;

  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: ConnectorControlRepository,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  /**
   * The credential keyring, read once. Without one the signing key is stored as key material
   * and the row says so; that is a weaker at-rest posture, not a broken channel.
   */
  private keyring(): CredentialKeyring {
    if (this.ring) return this.ring;
    try {
      this.ring = parseKeyring(loadApiEnv().TECHMAP_CREDENTIAL_KEYS);
    } catch {
      this.ring = new Map();
    }
    return this.ring;
  }

  private static view(row: CommandRow): CommandView {
    let payload: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(row.payload);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      // A payload that is not JSON is shown as empty rather than breaking the list. The agent
      // never sees it in that state: the queue only holds what this service wrote.
      payload = {};
    }

    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      payload,
      createdBy: row.created_by,
      createdAt: row.created_at.toISOString(),
      expiresAt: row.expires_at.toISOString(),
      deliveredAt: row.delivered_at ? row.delivered_at.toISOString() : null,
      finishedAt: row.finished_at ? row.finished_at.toISOString() : null,
      resultCode: row.result_code,
      resultMessage: row.result_message,
      attempts: row.attempts,
    };
  }

  private static releaseView(row: ReleaseRow): ReleaseView {
    return {
      id: row.id,
      version: row.version,
      downloadUrl: row.download_url,
      sha256: row.sha256,
      notes: row.notes,
      publishedAt: row.published_at.toISOString(),
    };
  }

  private static reportView(row: Omit<ReportRow, 'payload'>): ReportSummaryView {
    return {
      id: row.id,
      kind: row.kind,
      agentVersion: row.agent_version,
      byteSize: row.byte_size,
      receivedAt: row.received_at.toISOString(),
      summary: row.summary,
    };
  }

  /** Queueing an order is an owner's or an admin's act, never a technician's. */
  private static assertOwner(context: RequestContext): void {
    if (context.role !== 'tenant_owner' && context.role !== 'tenant_admin') {
      throw new ForbiddenException('Only an owner or an admin may command a connector');
    }
    assertCan(context.role, 'site', 'update');
  }

  async queueCommand(
    context: RequestContext,
    siteId: string,
    input: {
      kind: CommandKind;
      version?: string | null;
      deviceKey?: string | null;
      mac?: string | null;
      name?: string | null;
      ssid?: string | null;
      wifiPassword?: string | null;
      wirelessInterface?: string | null;
    },
  ): Promise<CommandView> {
    ConnectorControlService.assertOwner(context);

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const tokens = await this.repository.siteTokens(client, context.tenantId, siteId);
      const live = tokens.find(
        (token) => !token.revoked_at && token.expires_at.getTime() > Date.now(),
      );
      if (!live) {
        throw new BadRequestException({
          code: 'NO_CONNECTOR',
          message: 'No connector is enrolled for this site yet, so there is nothing to command',
        });
      }

      let payload = '{}';
      if (input.kind === 'device_rename' || input.kind === 'device_wifi') {
        payload = JSON.stringify(deviceOrder({ ...input, kind: input.kind }));
      }
      if (input.kind === 'update') {
        const release = input.version
          ? await this.repository.findRelease(client, input.version)
          : await this.repository.latestRelease(client);
        if (!release) {
          throw new BadRequestException({
            code: 'NO_RELEASE',
            message: input.version
              ? `No connector build ${input.version} has been published`
              : 'No connector build has been published yet, so there is no version to update to',
          });
        }
        payload = JSON.stringify({
          version: release.version,
          url: release.download_url,
          sha256: release.sha256,
        });
      }

      const hours = input.kind === 'update' ? UPDATE_HOURS : COMMAND_HOURS;
      const created = await this.repository.insertCommand(client, {
        tenantId: context.tenantId,
        siteId,
        tokenId: live.id,
        kind: input.kind,
        payload,
        createdBy: context.userId,
        expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000),
      });

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: `connector.command.${input.kind}`,
        targetType: 'connector_command',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { siteId, tokenId: live.id },
      });

      return ConnectorControlService.view(created);
    });
  }

  async listCommands(context: RequestContext, siteId: string, limit: number): Promise<CommandView[]> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const rows = await this.repository.listCommands(client, context.tenantId, siteId, limit);
      return rows.map((row) => ConnectorControlService.view(row));
    });
  }

  async listReports(
    context: RequestContext,
    siteId: string,
    limit: number,
  ): Promise<ReportSummaryView[]> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const rows = await this.repository.listReports(client, context.tenantId, siteId, limit);
      return rows.map((row) => ConnectorControlService.reportView(row));
    });
  }

  async readReport(
    context: RequestContext,
    siteId: string,
    reportId: string,
  ): Promise<ReportSummaryView & { payload: Record<string, unknown> }> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const row = await this.repository.readReport(client, context.tenantId, siteId, reportId);
      if (!row) throw new NotFoundException('No such report for this site');
      return { ...ConnectorControlService.reportView(row), payload: row.payload };
    });
  }

  async publishRelease(
    context: RequestContext,
    input: { version: string; downloadUrl: string; sha256: string; notes?: string | null },
  ): Promise<ReleaseView> {
    if (context.role !== 'tenant_owner' && context.role !== 'tenant_admin') {
      throw new ForbiddenException('Only an owner or an admin may publish a connector build');
    }

    const version = input.version.trim();
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
      throw new BadRequestException({ code: 'VERSION_INVALID', message: 'A version looks like 1.2.3' });
    }
    if (!/^https:\/\//.test(input.downloadUrl.trim())) {
      throw new BadRequestException({
        code: 'URL_INVALID',
        message: 'The download link must be https: an installer fetched over plain HTTP is an installer anyone can replace',
      });
    }
    const sha256 = input.sha256.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha256)) {
      throw new BadRequestException({
        code: 'CHECKSUM_INVALID',
        message: 'The checksum is the SHA-256 of the installer, 64 hex characters',
      });
    }

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      try {
        const row = await this.repository.insertRelease(client, {
          version,
          downloadUrl: input.downloadUrl.trim(),
          sha256,
          notes: input.notes ?? null,
          publishedBy: context.userId,
          publishedTenantId: context.tenantId,
        });
        return ConnectorControlService.releaseView(row);
      } catch (error) {
        // The version is the identity of a build: publishing it twice is a mistake to name,
        // not a row to overwrite under somebody else's order.
        if (isUniqueViolation(error)) {
          throw new ConflictException({
            code: 'RELEASE_EXISTS',
            message: `Build ${version} is already published`,
          });
        }
        throw error;
      }
    });
  }

  async listReleases(context: RequestContext, limit: number): Promise<ReleaseView[]> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const rows = await this.repository.listReleases(client, limit);
      return rows.map((row) => ConnectorControlService.releaseView(row));
    });
  }

  /**
   * The agent's side: "anything for me?".
   *
   * The signing key is handed over here the first time, and only here, because this is the
   * first request in which the agent proves it holds the site token and can still be reached.
   * A null answer is the normal case: an agent that polls every half minute mostly hears no.
   */
  async nextCommand(
    connector: ConnectorContext,
  ): Promise<{
    command: { id: string; kind: CommandKind; payload: string; expiresAt: string; signature: string } | null;
    signingKey: string | null;
  }> {
    return this.db.withTenantContext(
      { sub: 'connector', tenant_id: connector.tenantId, role: 'authenticated' },
      async (client) => {
        await this.repository.expireCommands(client, connector.tenantId, connector.tokenId);

        let handOver: string | null = null;
        let stored = await this.repository.readSigningKey(client, connector.tokenId);
        if (!stored) {
          const key = issueSigningKey();
          const sealed = sealSigningKey({
            key,
            tenantId: connector.tenantId,
            tokenId: connector.tokenId,
            keyring: this.keyring(),
          });
          const claimed = await this.repository.claimSigningKey(client, {
            tokenId: connector.tokenId,
            tenantId: connector.tenantId,
            siteId: connector.siteId,
            value: sealed.value,
            sealed: sealed.sealed,
          });
          if (claimed) {
            handOver = key.toString('base64');
            stored = { value: sealed.value, sealed: sealed.sealed };
          } else {
            // Another poll created it between the read and the write; the stored key wins.
            stored = await this.repository.readSigningKey(client, connector.tokenId);
          }
        }

        if (!stored) {
          throw new ConflictException({
            code: 'NO_SIGNING_KEY',
            message: 'This connector has no command key and one could not be issued',
          });
        }

        let key: Buffer;
        try {
          key = openSigningKey({
            value: stored.value,
            sealed: stored.sealed,
            tenantId: connector.tenantId,
            tokenId: connector.tokenId,
            keyring: this.keyring(),
          });
        } catch {
          throw new ConflictException({
            code: 'SIGNING_KEY_UNREADABLE',
            message:
              'The stored command key cannot be opened. Issue a new enrollment code and enrol this machine again.',
          });
        }

        const row = await this.repository.nextQueued(client, connector.tenantId, connector.tokenId);
        if (!row) return { command: null, signingKey: handOver };

        const expiresAt = row.expires_at.toISOString();
        const canonical = canonicalCommand({
          id: row.id,
          kind: row.kind,
          expiresAt,
          payload: row.payload,
        });

        return {
          command: {
            id: row.id,
            kind: row.kind,
            payload: row.payload,
            expiresAt,
            signature: signCommand(key, canonical),
          },
          signingKey: handOver,
        };
      },
    );
  }

  async recordResult(
    connector: ConnectorContext,
    commandId: string,
    input: { status: 'succeeded' | 'failed'; code?: string | null; message?: string | null },
  ): Promise<CommandView> {
    return this.db.withTenantContext(
      { sub: 'connector', tenant_id: connector.tenantId, role: 'authenticated' },
      async (client) => {
        const updated = await this.repository.finishCommand(client, connector.tenantId, commandId, {
          status: input.status,
          code: input.code ?? null,
          message: input.message ?? null,
        });
        if (!updated) {
          const existing = await this.repository.commandById(client, connector.tenantId, commandId);
          if (!existing) throw new NotFoundException('No such command for this connector');
          // Already settled: answering with the settled row keeps a retried report idempotent
          // instead of turning it into an error the agent would report as a failure.
          return ConnectorControlService.view(existing);
        }
        return ConnectorControlService.view(updated);
      },
    );
  }

  async uploadReport(
    connector: ConnectorContext,
    input: {
      commandId?: string | null;
      agentVersion: string;
      summary?: Record<string, unknown>;
      payload: Record<string, unknown>;
    },
  ): Promise<{ id: string; byteSize: number }> {
    const serialized = JSON.stringify(input.payload);
    const byteSize = Buffer.byteLength(serialized, 'utf8');
    if (byteSize > MAX_REPORT_BYTES) {
      throw new PayloadTooLargeException({
        code: 'REPORT_TOO_LARGE',
        message: `A diagnostic bundle may be at most ${MAX_REPORT_BYTES} bytes; this one is ${byteSize}`,
      });
    }

    return this.db.withTenantContext(
      { sub: 'connector', tenant_id: connector.tenantId, role: 'authenticated' },
      async (client) => {
        let commandId: string | null = null;
        if (input.commandId) {
          const command = await this.repository.commandById(client, connector.tenantId, input.commandId);
          // A command id that is not this connector's is dropped rather than linked: the
          // report is still worth keeping, the wrong link is not.
          if (command && command.token_id === connector.tokenId && command.site_id === connector.siteId) {
            commandId = command.id;
          }
        }

        const row = await this.repository.insertReport(client, {
          tenantId: connector.tenantId,
          siteId: connector.siteId,
          tokenId: connector.tokenId,
          commandId,
          agentVersion: input.agentVersion,
          summary: input.summary ?? {},
          payload: input.payload,
          byteSize,
        });

        return { id: row.id, byteSize: row.byte_size };
      },
    );
  }
}

/**
 * What a device order carries, and what it refuses to carry.
 *
 * Only the change itself. The router's address and credentials stay on the connector: an order
 * that named them would put a client's router password in a queue, a log and a database, and
 * the connector already knows how to reach its own network.
 *
 * A missing field is refused here, at the moment a person asks, rather than sent to a connector
 * that would fail it minutes later with a message nobody is watching.
 */
function deviceOrder(input: {
  kind: 'device_rename' | 'device_wifi';
  deviceKey?: string | null;
  mac?: string | null;
  name?: string | null;
  ssid?: string | null;
  wifiPassword?: string | null;
  wirelessInterface?: string | null;
}): Record<string, string> {
  const deviceKey = input.deviceKey?.trim();
  if (!deviceKey) {
    throw new BadRequestException({
      code: 'DEVICE_KEY_REQUIRED',
      message: 'Say which router on the site this is for',
    });
  }

  if (input.kind === 'device_rename') {
    const mac = input.mac?.trim();
    const name = input.name?.trim();
    if (!mac || !name) {
      throw new BadRequestException({
        code: 'DEVICE_RENAME_INCOMPLETE',
        message: 'A rename needs the device MAC address and the new name',
      });
    }
    return { deviceKey, mac, name };
  }

  const ssid = input.ssid?.trim();
  const password = input.wifiPassword ?? null;
  if (!ssid && !password) {
    throw new BadRequestException({
      code: 'DEVICE_WIFI_EMPTY',
      message: 'A Wi-Fi change needs a new network name, a new password, or both',
    });
  }
  if (password !== null && password.length < 8) {
    throw new BadRequestException({
      code: 'DEVICE_WIFI_PASSWORD_SHORT',
      message: 'A Wi-Fi password must be at least 8 characters, or the router will refuse it',
    });
  }

  const order: Record<string, string> = { deviceKey };
  if (ssid) order.ssid = ssid;
  if (password !== null) order.password = password;
  const wirelessInterface = input.wirelessInterface?.trim();
  if (wirelessInterface) order.interface = wirelessInterface;
  return order;
}
