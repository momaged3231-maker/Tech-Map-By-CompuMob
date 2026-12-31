import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { REMOTE_DESKTOP_CONFIG, type RemoteDesktopConfig } from '../remote-desktop.config';
import type { EmbedRequest, MeshCentralPort } from '../application/meshcentral.port';

/**
 * Phase 1: the iframe loads the MeshCentral server itself.
 *
 * MeshCentral answers on its own origin with its own sign-in. Inside the iframe the person
 * signs in once and the browser keeps that session, so the second time a Remote button is
 * pressed the window opens straight onto their machines. That is one sign-in more than the
 * finished feature needs and it is the honest state of this build: the login token that would
 * remove it needs the server's login-token key and has to be verified against a running
 * MeshCentral, which does not exist yet.
 *
 * What the person may see inside that window is decided by their MeshCentral account, not by
 * TechMap: the account is made for them on the MeshCentral host and given only the device
 * group of their own company. TechMap's own check (owner or admin, own tenant) decides whether
 * the window opens at all, and the audit row records that it did.
 */
@Injectable()
export class MeshCentralEmbed implements MeshCentralPort {
  constructor(@Inject(REMOTE_DESKTOP_CONFIG) private readonly config: RemoteDesktopConfig) {}

  embedUrl(request: EmbedRequest): string {
    const base = this.config.meshcentralUrl;
    if (!base) {
      throw new ServiceUnavailableException({
        message: 'MeshCentral is not configured on this server',
        code: 'REMOTE_DESKTOP_NOT_CONFIGURED',
      });
    }
    // A node id is carried on the session for the day deep links are wired; today the address
    // is the server's own screen, which is the only form that is known to work.
    void request.meshNodeId;
    return `${base}/`;
  }
}
