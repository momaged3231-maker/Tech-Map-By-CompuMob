/**
 * The rules the remote desktop screen needs, kept free of React so they can be tested
 * without booting Next.
 *
 * There are only three of them, and all three exist because the screen must never pretend
 * something is available when it is not:
 *
 *   - whether to offer the Remote button at all,
 *   - how long the session that is open has left,
 *   - and what to say when the API has already closed it.
 */

export interface RemoteDesktopConfig {
  /** The feature is on in the API's environment. Off is the default. */
  enabled: boolean;
  /** The API knows where MeshCentral is. */
  configured: boolean;
  /** This person's role may open a session, and both of the above are true. */
  mayOpen: boolean;
}

export const REMOTE_CONFIG_PATH = '/api/v1/remote-desktop/config';

/**
 * The button shows only when the API says this person may open a session.
 *
 * The API is the only place that knows the flag, the MeshCentral address and the caller's
 * role, so the web app never decides for itself that the feature is on. A missing answer (an
 * older API, a failed read) means no button, which is the safe direction.
 */
export function remoteAvailable(config: RemoteDesktopConfig | null | undefined): boolean {
  if (!config) return false;
  return config.enabled === true && config.configured === true && config.mayOpen === true;
}

export function minutesLeft(expiresAt: string, now: number = Date.now()): number {
  const ms = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.floor(ms / 60000));
}

/** What the header of the remote screen says about the time left. */
export function sessionTimeLabel(expiresAt: string, now: number = Date.now()): string {
  const left = minutesLeft(expiresAt, now);
  if (left <= 0) return 'This session has reached its time limit';
  if (left === 1) return 'About a minute left';
  if (left < 60) return `${left} minutes left`;
  const hours = Math.floor(left / 60);
  const minutes = left % 60;
  if (minutes === 0) return hours === 1 ? 'An hour left' : `${hours} hours left`;
  return `${hours}h ${minutes}m left`;
}

/** The sentence a person sees when the API refuses a session that is no longer open. */
export function closedSessionMessage(code: string | undefined): string {
  if (code === 'REMOTE_SESSION_CLOSED') return 'This session has ended. Open a new one from the asset.';
  if (code === 'REMOTE_DESKTOP_DISABLED') return 'Remote desktop is switched off on this server.';
  if (code === 'REMOTE_DESKTOP_NOT_CONFIGURED') return 'The remote server has not been set up yet.';
  if (code === 'PERMISSION_DENIED') return 'Only an owner or an admin can open a remote session.';
  return 'The remote session could not be opened.';
}
