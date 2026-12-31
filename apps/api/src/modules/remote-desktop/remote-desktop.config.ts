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
}

export const REMOTE_DESKTOP_CONFIG = Symbol('REMOTE_DESKTOP_CONFIG');

/** A session is usable for one working day, and no longer. */
export const REMOTE_SESSION_HOURS = 8;

export function remoteDesktopConfigFrom(source: {
  REMOTE_DESKTOP_ENABLED?: string | undefined;
  MESHCENTRAL_URL?: string | undefined;
}): RemoteDesktopConfig {
  const url = source.MESHCENTRAL_URL?.trim();
  return {
    enabled: source.REMOTE_DESKTOP_ENABLED?.trim().toLowerCase() === 'true',
    meshcentralUrl: url ? url.replace(/\/+$/, '') : null,
  };
}
