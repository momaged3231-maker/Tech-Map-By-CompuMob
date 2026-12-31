import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { REMOTE_DESKTOP_CONFIG, REMOTE_SESSION_HOURS, type RemoteDesktopConfig } from '../remote-desktop.config';
import { MESHCENTRAL_ADMIN_PORT, type MeshCentralAdminPort, type TenantWorkspace } from './meshcentral-admin.port';
import { MESHCENTRAL_PORT, type MeshCentralPort } from './meshcentral.port';
import { RemoteDesktopRepository, type RemoteSession } from '../infrastructure/remote-desktop.repository';

export interface StartedSession {
  session: RemoteSession;
  /** The address the browser loads. Never stored: it is minted per request. */
  embedUrl: string;
}

/**
 * Opening, reading and closing one remote desktop session.
 *
 * The rules, in the order they are applied:
 *
 *   1. The feature is on. Off is the default, and off answers 503 rather than 403, because
 *      nothing is being refused - the deployment simply does not have this yet.
 *   2. The role may do it. Only an owner or an admin of the company, per the permission
 *      matrix; everybody else in the company sees no button and gets no session.
 *   3. The machine is theirs. The asset is looked up inside the caller's own tenant, so a
 *      session cannot be opened for a machine in a company the caller does not belong to.
 *   4. It is recorded. The row and its audit event are written in one transaction, and the end
 *      is recorded the same way, so the trail cannot say a session started and forget that it
 *      stopped.
 */
@Injectable()
export class RemoteDesktopService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    @Inject(REMOTE_DESKTOP_CONFIG) private readonly config: RemoteDesktopConfig,
    @Inject(MESHCENTRAL_PORT) private readonly meshcentral: MeshCentralPort,
    @Inject(MESHCENTRAL_ADMIN_PORT) private readonly meshcentralAdmin: MeshCentralAdminPort,
    private readonly repository: RemoteDesktopRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  private assertEnabled(): void {
    if (!this.config.enabled) {
      throw new ServiceUnavailableException({
        message: 'Remote desktop is switched off on this server',
        code: 'REMOTE_DESKTOP_DISABLED',
      });
    }
  }

  /**
   * What the web app needs to decide whether to show a Remote button at all. Readable by
   * anyone signed in: it carries no machine, no address and no token.
   */
  configFor(context: RequestContext): { enabled: boolean; configured: boolean; mayOpen: boolean } {
    const mayOpen =
      this.config.enabled &&
      (context.role === 'tenant_owner' || context.role === 'tenant_admin') &&
      this.config.meshcentralUrl !== null;
    return {
      enabled: this.config.enabled,
      configured: this.config.meshcentralUrl !== null,
      mayOpen,
    };
  }

  async start(context: RequestContext, assetId: string | null): Promise<StartedSession> {
    this.assertEnabled();
    assertCan(context.role, 'remote', 'create');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      let asset = null;
      if (assetId) {
        asset = await this.repository.findAsset(client, context.tenantId, assetId);
        if (!asset) throw new NotFoundException('Asset not found');
      }

      // The company's own MeshCentral account, made on first use. Done before the row is
      // written and before the address is minted: a company that cannot be given its own group
      // must not be recorded as started, and must never be handed a window into the shared
      // account, because that window would show other companies' machines.
      const workspace = await this.ensureWorkspace(client, context.tenantId);

      const expiresAt = new Date(Date.now() + REMOTE_SESSION_HOURS * 60 * 60 * 1000);
      const session = await this.repository.insert(client, {
        tenantId: context.tenantId,
        assetId: asset?.id ?? null,
        siteId: asset?.siteId ?? null,
        openedBy: context.userId,
        meshNodeId: asset?.meshNodeId ?? null,
        expiresAt,
      });

      // Minted before the audit write: an address that cannot be built is a session that
      // should not be recorded as started, and the throw rolls the insert back with it.
      const embedUrl = this.meshcentral.embedUrl({
        sessionId: session.id,
        tenantId: context.tenantId,
        assetId: session.assetId,
        meshNodeId: session.meshNodeId,
        meshcentralUserId: workspace ? `user//${workspace.username}` : null,
      });

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'remote.session.started',
        targetType: 'remote_session',
        targetId: session.id,
        requestId: context.requestId,
        metadata: {
          assetId: session.assetId,
          assetName: asset?.name ?? null,
          siteId: session.siteId,
          expiresAt: session.expiresAt,
        },
      });

      return { session, embedUrl };
    });
  }

  /**
   * The link another machine in this company installs the agent from.
   *
   * This is what makes the connector useful beyond the one PC it runs on: the person at the
   * client's site opens this link on any other Windows machine (or the connector opens it for
   * them, over WinRM, once that lands) and the machine joins this company's own device group -
   * never another company's, and never the shared account.
   */
  async agentInvite(context: RequestContext, hours = 24): Promise<{ url: string; hours: number }> {
    this.assertEnabled();
    assertCan(context.role, 'remote', 'create');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const workspace = await this.ensureWorkspace(client, context.tenantId);
      if (!workspace) {
        throw new ServiceUnavailableException({
          message: 'This company has no MeshCentral group yet',
          code: 'REMOTE_DESKTOP_PROVISION_FAILED',
        });
      }
      return { url: await this.meshcentralAdmin.inviteLink(workspace.meshId, hours), hours };
    });
  }

  /**
   * One session, for the page that is showing it.
   *
   * The person who opened it may read it, and so may an owner or an admin - the same two
   * roles that may open one. A viewer who somehow has the id gets a refusal, not a window.
   */
  async get(context: RequestContext, sessionId: string): Promise<StartedSession> {
    this.assertEnabled();
    assertCan(context.role, 'remote', 'read');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const session = await this.repository.find(client, context.tenantId, sessionId);
      if (!session) throw new NotFoundException('Remote session not found');
      this.assertMaySee(context, session);

      // Expiry is applied on read as well as on the way in, so a page that is opened after the
      // window closed says so instead of handing out an address that no longer means anything.
      const effective = await this.expireIfDue(client, context, session);
      if (effective.status !== 'open') {
        throw new ForbiddenException({
          message: 'This remote session has ended. Open a new one from the asset.',
          code: 'REMOTE_SESSION_CLOSED',
        });
      }

      const tenant = await this.repository.tenantWorkspace(client, context.tenantId);
      return {
        session: effective,
        embedUrl: this.meshcentral.embedUrl({
          sessionId: effective.id,
          tenantId: context.tenantId,
          assetId: effective.assetId,
          meshNodeId: effective.meshNodeId,
          // Reading an existing session never provisions: the account either exists already or
          // the session falls back to the shared one, exactly as it was opened.
          meshcentralUserId: tenant?.workspace ? `user//${tenant.workspace.username}` : null,
        }),
      };
    });
  }

  async end(context: RequestContext, sessionId: string, reason: string | null): Promise<RemoteSession> {
    this.assertEnabled();
    assertCan(context.role, 'remote', 'create');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const session = await this.repository.find(client, context.tenantId, sessionId);
      if (!session) throw new NotFoundException('Remote session not found');
      this.assertMaySee(context, session);

      const closed = await this.repository.end(client, context.tenantId, sessionId, 'ended', reason);
      // Already closed: answer what is there rather than inventing a second end time.
      if (!closed) return session;

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'remote.session.ended',
        targetType: 'remote_session',
        targetId: closed.id,
        requestId: context.requestId,
        metadata: {
          assetId: closed.assetId,
          reason,
          minutes: minutesBetween(closed.startedAt, closed.endedAt),
        },
      });

      return closed;
    });
  }

  /**
   * The company's own MeshCentral group and account, created on first use and remembered.
   *
   * A failure here fails the session. The alternative - opening the window as the shared account
   * - would show one client another client's machines, which is the thing this whole layer
   * exists to prevent.
   */
  private async ensureWorkspace(
    client: Parameters<Parameters<UnitOfWork['withTenantContext']>[1]>[0],
    tenantId: string,
  ): Promise<TenantWorkspace | null> {
    const tenant = await this.repository.tenantWorkspace(client, tenantId);
    if (!tenant) return null;
    if (tenant.workspace) return tenant.workspace;

    try {
      const workspace = await this.meshcentralAdmin.ensureWorkspace({
        tenantId,
        tenantName: tenant.tenantName,
        existing: null,
      });
      await this.repository.saveTenantWorkspace(client, tenantId, workspace);
      return workspace;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException({
        message: 'Could not give this company its own MeshCentral group',
        code: 'REMOTE_DESKTOP_PROVISION_FAILED',
      });
    }
  }

  private assertMaySee(context: RequestContext, session: RemoteSession): void {
    const isOwnerOrAdmin = context.role === 'tenant_owner' || context.role === 'tenant_admin';
    if (session.openedBy !== context.userId && !isOwnerOrAdmin) {
      throw new ForbiddenException({
        message: 'That remote session belongs to somebody else',
        code: 'REMOTE_SESSION_FORBIDDEN',
      });
    }
  }

  private async expireIfDue(
    client: Parameters<AuditPort['record']>[0],
    context: RequestContext,
    session: RemoteSession,
  ): Promise<RemoteSession> {
    if (session.status !== 'open') return session;
    if (new Date(session.expiresAt).getTime() > Date.now()) return session;

    const expired = await this.repository.end(client, context.tenantId, session.id, 'expired', 'time limit');
    if (!expired) return session;

    await this.audit.record(client, {
      tenantId: context.tenantId,
      actorUserId: context.userId,
      action: 'remote.session.expired',
      targetType: 'remote_session',
      targetId: expired.id,
      requestId: context.requestId,
      metadata: { assetId: expired.assetId, minutes: minutesBetween(expired.startedAt, expired.endedAt) },
    });

    return expired;
  }
}

function minutesBetween(from: string, to: string | null): number | null {
  if (!to) return null;
  const ms = new Date(to).getTime() - new Date(from).getTime();
  return ms >= 0 ? Math.round(ms / 60000) : null;
}
