/**
 * Changing something on a device in the client's network, from TechMap.
 *
 * Two things this interface insists on, because they are the two ways this feature goes wrong:
 *
 *   - It talks to the device over the network it lives on, which in practice means from the
 *     connector machine inside the client's network, not from the API server. The router is
 *     not reachable from the internet, and it should not become reachable for this.
 *   - Credentials are passed in per call and never stored, never logged and never returned.
 *     The driver is handed them, uses them, and they die with the call.
 *
 * What a driver may do is deliberately narrow: rename a device, change a Wi-Fi network's name
 * and password. Not "run a command on the router". A narrow interface is what keeps a bug here
 * from becoming a way to reconfigure a client's whole network.
 */
export interface RouterTarget {
  /** Host name or address of the router, as reachable from the connector machine. */
  host: string;
  /** `https` unless a test stand-in needs plain HTTP. Real routers use https. */
  scheme?: 'https' | 'http';
  /** Skip certificate verification. RouterOS ships a self-signed certificate by default. */
  allowSelfSigned?: boolean;
  username: string;
  /** Used for this call only. Never stored, never logged. */
  password: string;
}

export interface RenameDeviceInput extends RouterTarget {
  /** The device's hardware address, which is how a router knows a machine across IP changes. */
  mac: string;
  name: string;
}

export interface SetWifiInput extends RouterTarget {
  /** The wireless interface to change. Null means the driver picks the only one it finds. */
  wirelessInterface: string | null;
  ssid: string;
  /** The new pre-shared key. Used for this call only. */
  wifiPassword: string;
}

export interface DeviceControlDriver {
  /** Which brand this driver speaks for, as stored on the site. */
  readonly brand: 'mikrotik' | 'unifi' | 'omada';
  /** Renames the device the router knows by that MAC address. */
  renameDevice(input: RenameDeviceInput): Promise<void>;
  /** Changes the SSID and the Wi-Fi password of one wireless network. */
  setWifi(input: SetWifiInput): Promise<void>;
}

export const DEVICE_CONTROL_DRIVERS = Symbol('DEVICE_CONTROL_DRIVERS');
