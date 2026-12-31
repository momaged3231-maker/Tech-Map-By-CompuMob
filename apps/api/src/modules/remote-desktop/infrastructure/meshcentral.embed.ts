import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { REMOTE_DESKTOP_CONFIG, type RemoteDesktopConfig } from '../remote-desktop.config';
import { mintLoginToken, meshcentralUrl } from '../application/meshcentral-login-token';
import type { EmbedRequest, MeshCentralPort } from '../application/meshcentral.port';

/**
 * The iframe address: MeshCentral's own screen, already signed in, on the machine the session
 * was opened for.
 *
 * The login token is what removes the second sign-in. It is minted here, per request, from the
 * server's own key, and handed to one browser in one URL; it is never stored, never logged and
 * never written to the session row.
 *
 * When the key is not configured the address is still returned, without a token: MeshCentral
 * then shows its own sign-in once per browser session. That is a working product and a worse
 * experience, which is exactly the trade the flag makes visible instead of hiding.
 *
 * The account is the company's own (`meshcentralUserId` on the request): its device group holds
 * only that company's machines, so MeshCentral refuses to show anything else even if TechMap were
 * to ask for it. The shared account (`MESHCENTRAL_USER_ID`) is the fallback for a company that has
 * not been provisioned yet.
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

    if (!this.config.loginTokenKey) {
      return `${base}/`;
    }

    const token = mintLoginToken({
      userId: request.meshcentralUserId ?? this.config.meshcentralUserId,
      keyHex: this.config.loginTokenKey,
    });
    return meshcentralUrl({ baseUrl: base, token, nodeId: request.meshNodeId });
  }
}
