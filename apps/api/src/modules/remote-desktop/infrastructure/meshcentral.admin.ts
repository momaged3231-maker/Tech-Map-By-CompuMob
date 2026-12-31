import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { REMOTE_DESKTOP_CONFIG, type RemoteDesktopConfig } from '../remote-desktop.config';
import { encodeAuthCookie } from '../application/meshcentral-login-token';
import type { MeshCentralAdminPort, TenantWorkspace } from '../application/meshcentral-admin.port';

/**
 * The server-to-server side of MeshCentral: making a company its own device group and its own
 * account, so "sees only its own machines" is true inside MeshCentral and not only in TechMap.
 *
 * It speaks MeshCentral's own control protocol - a WebSocket to `/control.ashx`, authenticated
 * with an `?auth=` cookie, carrying JSON actions - because that is the same door the MeshCentral
 * admin console uses. No extra package and no second server: the admin account's cookie is
 * minted from the login token key TechMap already holds.
 *
 * Everything here is written to be safe to call twice. `ensureWorkspace` looks first and only
 * creates what is missing, so a retry after a dropped socket cannot make a second device group
 * or a second account.
 */
@Injectable()
export class MeshCentralAdmin implements MeshCentralAdminPort {
  constructor(@Inject(REMOTE_DESKTOP_CONFIG) private readonly config: RemoteDesktopConfig) {}

  private get baseUrl(): string {
    const url = this.config.meshcentralUrl;
    if (!url) {
      throw new ServiceUnavailableException({
        message: 'MeshCentral is not configured on this server',
        code: 'REMOTE_DESKTOP_NOT_CONFIGURED',
      });
    }
    return url;
  }

  private adminCookie(): string {
    const key = this.config.loginTokenKey;
    if (!key) {
      throw new ServiceUnavailableException({
        message: 'MeshCentral login token key is not configured on this server',
        code: 'REMOTE_DESKTOP_NOT_CONFIGURED',
      });
    }
    return encodeAuthCookie({ userId: this.config.adminUserId, keyHex: key });
  }

  async ensureWorkspace(input: {
    tenantId: string;
    tenantName: string;
    existing: TenantWorkspace | null;
  }): Promise<TenantWorkspace> {
    const username = input.existing?.username ?? tenantUsername(input.tenantId);
    const session = await this.connect(this.adminCookie());
    try {
      const meshId = input.existing?.meshId ?? (await this.ensureMesh(session, input.tenantName));
      await this.ensureUser(session, username);
      await this.shareMesh(session, meshId, username);
      return { meshId, username };
    } finally {
      session.close();
    }
  }

  /**
   * The link a machine in this company's group installs the agent from. The link carries the
   * group and a one-time invitation cookie, so the person installing it needs no account.
   */
  async inviteLink(meshId: string, hours = 24): Promise<string> {
    const session = await this.connect(this.adminCookie());
    try {
      const reply = await session.call('createInviteLink', { meshid: meshId, expire: hours, flags: 0 });
      const url = reply.url;
      if (typeof url !== 'string' || url === '') {
        throw new ServiceUnavailableException({
          message: 'MeshCentral did not return an invite link',
          code: 'REMOTE_DESKTOP_INVITE_FAILED',
        });
      }
      return url;
    } finally {
      session.close();
    }
  }

  private async ensureMesh(session: AdminSession, tenantName: string): Promise<string> {
    const name = meshName(tenantName);
    const listed = await session.call('meshes');
    const found = (listed.meshes ?? []).find((mesh) => mesh.name === name);
    if (found?._id) return found._id;

    const created = await session.call('createmesh', { meshname: name, meshtype: 2, desc: `TechMap: ${tenantName}` });
    if (typeof created.meshid !== 'string' || created.meshid === '') {
      throw new ServiceUnavailableException({
        message: 'MeshCentral did not create the company device group',
        code: 'REMOTE_DESKTOP_PROVISION_FAILED',
      });
    }
    return created.meshid;
  }

  private async ensureUser(session: AdminSession, username: string): Promise<void> {
    const listed = await session.call('users');
    const exists = (listed.users ?? []).some((user) => user._id === `user//${username}`);
    if (exists) return;

    const created = await session.call('adduser', {
      username,
      // The account never signs in with a password: TechMap mints a login token for it. A
      // password is still required to create the account, so it is random and then dropped.
      pass: randomPassword(),
      realname: username,
    });
    if (created.result !== 'ok' && !String(created.result ?? '').includes('already')) {
      throw new ServiceUnavailableException({
        message: 'MeshCentral did not create the company account',
        code: 'REMOTE_DESKTOP_PROVISION_FAILED',
      });
    }
  }

  private async shareMesh(session: AdminSession, meshId: string, username: string): Promise<void> {
    const listed = await session.call('meshes');
    const mesh = (listed.meshes ?? []).find((entry) => entry._id === meshId);
    if (mesh?.links?.[`user//${username}`]) return;

    const shared = await session.call('addmeshuser', {
      userids: [`user//${username}`],
      meshid: meshId,
      meshadmin: MESH_FULL_RIGHTS,
    });
    if (shared.success !== 1) {
      throw new ServiceUnavailableException({
        message: 'MeshCentral did not give the company account its device group',
        code: 'REMOTE_DESKTOP_PROVISION_FAILED',
      });
    }
  }

  private async connect(auth: string): Promise<AdminSession> {
    const wsUrl = `${this.baseUrl.replace(/^http/, 'ws')}/control.ashx?auth=${auth}`;
    return openAdminSession(wsUrl, ADMIN_TIMEOUT_MS);
  }
}

/** Full rights over one device group, which is what a company account gets on its own group. */
const MESH_FULL_RIGHTS = 0xffffffff;
const ADMIN_TIMEOUT_MS = 10_000;

/** The device group's name, in a form an operator can recognise in the MeshCentral console. */
export function meshName(tenantName: string): string {
  return `TechMap: ${tenantName.trim()}`;
}

/**
 * The MeshCentral account name for a company. Derived from the tenant id so a retry lands on
 * the same account instead of a second one; MeshCentral allows letters, digits, `-` and `_`.
 */
export function tenantUsername(tenantId: string): string {
  return `tm-${tenantId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24).toLowerCase()}`;
}

function randomPassword(): string {
  // Only ever used to satisfy MeshCentral's "an account needs a password" rule. It is not
  // stored, not returned and not used to sign in.
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
}

interface AdminSession {
  call(action: string, extra?: Record<string, unknown>): Promise<MeshCentralReply>;
  close(): void;
}

interface MeshEntry {
  _id?: string;
  name?: string;
  links?: Record<string, unknown>;
}

interface MeshCentralReply {
  action?: string;
  meshes?: MeshEntry[];
  users?: { _id?: string }[];
  meshid?: string;
  url?: string;
  result?: string;
  success?: number;
}

/**
 * One short-lived admin connection: open, a few actions, close.
 *
 * A reply is matched by its `action`, because MeshCentral does not always echo the `responseid`
 * back; the connection also sends its own unsolicited messages (server info, user info) which
 * are ignored.
 */
export function openAdminSession(url: string, timeoutMs: number): Promise<AdminSession> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const waiters = new Map<string, { resolve: (reply: MeshCentralReply) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
    let counter = 0;

    const fail = (error: Error) => {
      for (const waiter of waiters.values()) {
        clearTimeout(waiter.timer);
        waiter.reject(error);
      }
      waiters.clear();
      try {
        socket.close();
      } catch {
        // Closing a socket that is already gone is not an error worth reporting.
      }
      reject(error);
    };

    socket.addEventListener('message', (event: MessageEvent) => {
      let reply: MeshCentralReply;
      try {
        reply = JSON.parse(String(event.data)) as MeshCentralReply;
      } catch {
        return;
      }
      if (reply.action === 'close') {
        fail(new Error(`MeshCentral closed the connection: ${String((reply as { cause?: string }).cause ?? 'unknown')}`));
        return;
      }
      const waiter = reply.action ? waiters.get(reply.action) : undefined;
      if (!waiter) return;
      clearTimeout(waiter.timer);
      waiters.delete(reply.action as string);
      waiter.resolve(reply);
    });

    socket.addEventListener('error', () => fail(new Error('MeshCentral admin connection failed')));
    socket.addEventListener('close', () => {
      if (waiters.size > 0) fail(new Error('MeshCentral admin connection closed'));
    });

    socket.addEventListener('open', () => {
      resolve({
        call(action: string, extra: Record<string, unknown> = {}) {
          return new Promise<MeshCentralReply>((resolveCall, rejectCall) => {
            const timer = setTimeout(() => {
              waiters.delete(action);
              rejectCall(new Error(`MeshCentral did not answer ${action} within ${timeoutMs}ms`));
            }, timeoutMs);
            waiters.set(action, { resolve: resolveCall, reject: rejectCall, timer });
            socket.send(JSON.stringify({ ...extra, action, responseid: `techmap-${(counter += 1)}` }));
          });
        },
        close() {
          try {
            socket.close();
          } catch {
            // Already closed.
          }
        },
      });
    });
  });
}
