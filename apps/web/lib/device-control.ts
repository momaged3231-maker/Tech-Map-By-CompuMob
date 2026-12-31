/**
 * The rules the device-control screen needs, kept free of React so they can be tested without
 * booting Next.
 *
 * The screen may do two things to a device in a client's network: give it the name the client
 * uses, or change a Wi-Fi network's name and key. Everything here exists so the screen never
 * offers a change the API would refuse, and never shows a queued order as if it had happened.
 */

export type DeviceOrderKind = 'device_rename' | 'device_wifi';

export type CommandStatus = 'queued' | 'delivered' | 'succeeded' | 'failed' | 'expired';

export interface DeviceOrderInput {
  kind: DeviceOrderKind;
  /** The router's key, as the connector stores it. */
  deviceKey: string;
  mac?: string;
  name?: string;
  ssid?: string;
  wifiPassword?: string;
  wirelessInterface?: string;
}

export const DEVICE_ORDERS_PATH = (siteId: string): string =>
  `/api/v1/sites/${siteId}/connector-commands`;

/**
 * What is wrong with this order, in the words a person reads. Null means it is ready to send.
 *
 * The same rules the API applies, checked here so the button can be off before a round trip
 * rather than after one.
 */
export function orderProblem(input: DeviceOrderInput): string | null {
  if (!input.deviceKey.trim()) return 'Choose the router this change is for.';

  if (input.kind === 'device_rename') {
    if (!input.mac?.trim()) return 'Give the MAC address of the device to rename.';
    if (!/^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(input.mac.trim())) {
      return 'A MAC address looks like AA:BB:CC:DD:EE:01.';
    }
    if (!input.name?.trim()) return 'Give the device its new name.';
    if (input.name.trim().length > 80) return 'A device name is at most 80 characters.';
    return null;
  }

  const ssid = input.ssid?.trim() ?? '';
  const password = input.wifiPassword ?? '';
  if (!ssid && !password) return 'Change the network name, the password, or both.';
  if (ssid.length > 32) return 'A network name is at most 32 characters.';
  if (password && password.length < 8) return 'A Wi-Fi password needs at least 8 characters.';
  if (password.length > 63) return 'A Wi-Fi password is at most 63 characters.';
  return null;
}

/** The body the API expects: the change and the router, and nothing about how to get in. */
export function orderBody(input: DeviceOrderInput): Record<string, string> {
  const body: Record<string, string> = { kind: input.kind, deviceKey: input.deviceKey.trim() };
  if (input.kind === 'device_rename') {
    body.mac = input.mac?.trim() ?? '';
    body.name = input.name?.trim() ?? '';
    return body;
  }
  const ssid = input.ssid?.trim();
  if (ssid) body.ssid = ssid;
  if (input.wifiPassword) body.wifiPassword = input.wifiPassword;
  const wirelessInterface = input.wirelessInterface?.trim();
  if (wirelessInterface) body.wirelessInterface = wirelessInterface;
  return body;
}

/** An order is only worth waiting on while it is queued or delivered. */
export function isWaiting(status: CommandStatus): boolean {
  return status === 'queued' || status === 'delivered';
}

/**
 * What happened, in one sentence. A queued order says so plainly rather than looking finished:
 * the connector may be offline, and "sent" is not "done".
 */
export function commandSentence(command: {
  kind: string;
  status: CommandStatus;
  resultMessage?: string | null;
}): string {
  const what = command.kind === 'device_rename' ? 'The rename' : 'The Wi-Fi change';
  switch (command.status) {
    case 'queued':
      return `${what} is waiting for the connector to pick it up.`;
    case 'delivered':
      return `${what} reached the connector and is running.`;
    case 'succeeded': {
      const message = command.resultMessage?.trim() ?? '';
      // The connector answers "Done: device_rename", which is a code wearing a sentence. The
      // screen says what happened instead, and keeps the connector's words when they add
      // something a person can use.
      if (!message || /^done:\s*device_(rename|wifi)$/i.test(message)) {
        return command.kind === 'device_rename'
          ? 'The device now has its new name.'
          : 'The Wi-Fi network now has its new name and key.';
      }
      return message;
    }
    case 'failed':
      return command.resultMessage?.trim() || `${what} failed. The connector did not say why.`;
    case 'expired':
      return `${what} expired before the connector collected it. Nothing was changed.`;
    default:
      return `${what} is in an unknown state.`;
  }
}

export type CommandTone = 'ok' | 'bad' | 'waiting';

export function commandTone(status: CommandStatus): CommandTone {
  if (status === 'succeeded') return 'ok';
  if (status === 'failed' || status === 'expired') return 'bad';
  return 'waiting';
}

export interface RouterRow {
  deviceKey: string;
  address: string | null;
  vendor: string | null;
  model: string | null;
  driver: string;
  baseUrl?: string | null;
}

/**
 * The entry to paste into the connector's `routers.json`.
 *
 * The screen never asks for a router password. It shows where the entry goes and what shape it
 * takes, with the password left as a placeholder, because the credential belongs on the machine
 * inside the client's network and nowhere else.
 */
export function routersJsonEntry(router: RouterRow): string {
  return JSON.stringify(
    {
      deviceKey: router.deviceKey,
      address: router.address ?? '',
      baseUrl: router.baseUrl ?? (router.address ? `https://${router.address}` : ''),
      vendor: router.vendor ?? '',
      model: router.model ?? '',
      driverId: router.driver === 'unknown' ? 'mikrotik-routeros' : router.driver,
      username: '',
      password: '<the router password, typed on the connector machine>',
    },
    null,
    2,
  );
}

/** The drivers this build can talk to, for the setup card. */
export const KNOWN_DRIVERS: { id: string; label: string; tested: boolean }[] = [
  { id: 'mikrotik-routeros', label: 'MikroTik RouterOS 7+', tested: false },
];
