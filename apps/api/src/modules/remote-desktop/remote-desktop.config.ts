/**
 * Whether remote desktop is on, and where MeshCentral answers.
 *
 * Phase 1 ships behind a flag that is off by default: with REMOTE_DESKTOP_ENABLED unset or
 * anything but 'true', every endpoint here answers 503 and the web app does not show the
 * button. The deployed product therefore behaves exactly as it did before this module existed,
 * which is what makes it safe to merge the code before the MeshCentral host exists.
 */
export interface RemoteDesktopConfig {
  enabled: boolean;
  /** The base URL of the MeshCentral server, without a trailing slash. Null means not set up. */
  meshcentralUrl: string | null;
  /**
   * The MeshCentral account the window opens as, in MeshCentral's own form (`user//name`).
   *
   * One account for now: the device group it belongs to decides what can be seen, and TechMap's
   * own check decides who may open a window at all. A MeshCentral account per TechMap person is
   * the next step, and this is the field that goes away when it lands.
   */
  meshcentralUserId: string;
  /** The server's login token key, hex. Null means tokens cannot be minted: sign-in stays manual. */
  loginTokenKey: string | null;
  /**
   * The MeshCentral administrator TechMap acts as when it creates a company's device group and
   * account. Only used for provisioning; sessions are opened as the company's own account.
   */
  adminUserId: string;
}

export const REMOTE_DESKTOP_CONFIG = Symbol('REMOTE_DESKTOP_CONFIG');

/** A session is usable for one working day, and no longer. */
export const REMOTE_SESSION_HOURS = 8;

export function remoteDesktopConfigFrom(source: {
  REMOTE_DESKTOP_ENABLED?: string | undefined;
  MESHCENTRAL_URL?: string | undefined;
  MESHCENTRAL_USER_ID?: string | undefined;
  MESHCENTRAL_LOGIN_TOKEN_KEY?: string | undefined;
  MESHCENTRAL_ADMIN_USER_ID?: string | undefined;
}): RemoteDesktopConfig {
  const url = source.MESHCENTRAL_URL?.trim();
  const userId = source.MESHCENTRAL_USER_ID?.trim();
  const tokenKey = source.MESHCENTRAL_LOGIN_TOKEN_KEY?.trim();
  const adminUserId = source.MESHCENTRAL_ADMIN_USER_ID?.trim();
  return {
    enabled: source.REMOTE_DESKTOP_ENABLED?.trim().toLowerCase() === 'true',
    meshcentralUrl: url ? url.replace(/\/+$/, '') : null,
    meshcentralUserId: userId && userId !== '' ? userId : 'user//techmap',
    loginTokenKey: tokenKey && tokenKey !== '' ? tokenKey : null,
    adminUserId: adminUserId && adminUserId !== '' ? adminUserId : 'user//admin',
  };
}
