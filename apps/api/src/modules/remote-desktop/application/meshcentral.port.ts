/**
 * The one thing this module needs from MeshCentral: the address of a window that shows a
 * machine, for one person, for a few hours.
 *
 * It is a port and not a function because the address is the part of remote desktop that is
 * still moving. Phase 1 opens MeshCentral's own screen and the person signs in there once per
 * browser session; the MeshCentral login-token key that would skip that sign-in is not wired
 * yet, and pretending it is would be a lie in the code. When it is wired, only the
 * implementation behind this port changes - the session record, the permission check and the
 * audit trail around it stay exactly as they are.
 */
export interface EmbedRequest {
  sessionId: string;
  tenantId: string;
  assetId: string | null;
  /** The MeshCentral node, when the asset is known to have an agent on it. */
  meshNodeId: string | null;
  /**
   * The company's own MeshCentral account (`user//name`). Null falls back to the shared account,
   * which is only right before provisioning has run.
   */
  meshcentralUserId?: string | null;
}

export interface MeshCentralPort {
  /** The address the iframe loads. Throws when MeshCentral is not configured. */
  embedUrl(request: EmbedRequest): string;
}

export const MESHCENTRAL_PORT = Symbol('MESHCENTRAL_PORT');
