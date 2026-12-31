import { Injectable } from '@nestjs/common';
import type {
  DeviceControlDriver,
  RenameDeviceInput,
  RouterTarget,
  SetWifiInput,
} from '../application/device-control.port';

/**
 * MikroTik RouterOS, over its REST API (`/rest`, RouterOS 7 and later).
 *
 * Two operations only, both narrow:
 *
 *   rename    finds the DHCP lease with that MAC and writes the name into its comment, which is
 *             the field RouterOS shows next to the lease. It does not touch addresses, pools or
 *             firewall rules.
 *   Wi-Fi     writes the SSID on the wireless interface and the pre-shared key on the security
 *             profile that interface uses. Both are needed: RouterOS keeps the visible name and
 *             the key in two different places.
 *
 * Everything here is untested against a real RouterOS: there is no router in the sandbox. The
 * request shapes are tested against a stand-in HTTP server that answers the way RouterOS does,
 * and the first real run against a client's router is what confirms them.
 */
@Injectable()
export class MikrotikDriver implements DeviceControlDriver {
  readonly brand = 'mikrotik' as const;

  async renameDevice(input: RenameDeviceInput): Promise<void> {
    const mac = normaliseMac(input.mac);
    const leases = await this.call<RouterOsLease[]>(input, 'GET', '/ip/dhcp-server/lease');
    const lease = leases.find((entry) => normaliseMac(entry['mac-address'] ?? '') === mac);
    if (!lease?.['.id']) {
      throw new Error(`No DHCP lease for ${mac} on this router`);
    }
    await this.call(input, 'PATCH', `/ip/dhcp-server/lease/${encodeURIComponent(lease['.id'])}`, {
      comment: input.name,
    });
  }

  async setWifi(input: SetWifiInput): Promise<void> {
    const interfaces = await this.call<RouterOsWireless[]>(input, 'GET', '/interface/wireless');
    const wireless = input.wirelessInterface
      ? interfaces.find((entry) => entry.name === input.wirelessInterface)
      : interfaces.length === 1
        ? interfaces[0]
        : undefined;
    if (!wireless?.['.id']) {
      throw new Error(
        input.wirelessInterface
          ? `No wireless interface named ${input.wirelessInterface} on this router`
          : 'This router has more than one wireless interface; say which one to change',
      );
    }

    await this.call(input, 'PATCH', `/interface/wireless/${encodeURIComponent(wireless['.id'])}`, {
      ssid: input.ssid,
    });

    const profileName = wireless['security-profile'] ?? 'default';
    const profiles = await this.call<RouterOsSecurityProfile[]>(
      input,
      'GET',
      '/interface/wireless/security-profiles',
    );
    const profile = profiles.find((entry) => entry.name === profileName);
    if (!profile?.['.id']) {
      throw new Error(`No security profile named ${profileName} on this router`);
    }
    await this.call(
      input,
      'PATCH',
      `/interface/wireless/security-profiles/${encodeURIComponent(profile['.id'])}`,
      { 'wpa2-pre-shared-key': input.wifiPassword },
    );
  }

  /**
   * One REST call.
   *
   * The password goes in the Authorization header and nowhere else: not in the URL, not in the
   * body, not in the error message. RouterOS answers errors as a JSON object with `detail`, and
   * that detail is passed through without the request that caused it.
   */
  private async call<T>(
    target: RouterTarget,
    method: 'GET' | 'PATCH',
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const base = `${target.scheme ?? 'https'}://${target.host}/rest`;
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${target.username}:${target.password}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
    };
    if (body) init.body = JSON.stringify(body);
    const response = await fetch(`${base}${path}`, init);

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`RouterOS refused ${method} ${path}: ${response.status} ${detail.slice(0, 200)}`);
    }
    if (method === 'GET') {
      return (await response.json()) as T;
    }
    return undefined as T;
  }
}

interface RouterOsLease {
  '.id'?: string;
  'mac-address'?: string;
  comment?: string;
}

interface RouterOsWireless {
  '.id'?: string;
  name?: string;
  ssid?: string;
  'security-profile'?: string;
}

interface RouterOsSecurityProfile {
  '.id'?: string;
  name?: string;
}

/** RouterOS shows MAC addresses in upper case with colons; compare them in one form. */
export function normaliseMac(mac: string): string {
  return mac.trim().toUpperCase().replace(/-/g, ':');
}
