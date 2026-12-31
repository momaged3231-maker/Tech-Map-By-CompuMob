# Device control: renaming a device and changing a Wi-Fi network

What this is: from the TechMap web app, change something on a device in a client's network -
give a machine the name the client actually uses, change a Wi-Fi network's name or key - without
logging into the router.

It is the same idea as the remote desktop work: the connector machine sits inside the client's
network, so it is the thing that can reach the router. Nothing here makes a router reachable
from the internet.

## The path an order takes

1. A person with the owner or admin role asks for a change, in the web app.
2. The API writes it into the connector's signed command queue (`connector_commands`), kind
   `device_rename` or `device_wifi`. The order carries the router's **device key** and the change
   - a MAC and a new name, or a new SSID and key. It never carries the router's address or
   credentials.
3. The connector polls, verifies the signature with its own key, and checks the kind is one it
   knows.
4. `DeviceOrderDispatcher` finds that device key in the connector's own router store, builds a
   `RouterCommand`, and `RouterCommandExecutor` checks the driver claims the capability before
   running it.
5. The driver talks to the router - MikroTik over RouterOS REST today.
6. The result, including a refusal, is reported back and shows in the app.

## Where the router credentials live

In `routers.json` next to the connector's configuration, on the connector machine:

```json
[
  {
    "deviceKey": "mikrotik-main",
    "address": "192.168.88.1",
    "baseUrl": "https://192.168.88.1",
    "vendor": "MikroTik",
    "model": "hEX",
    "driverId": "mikrotik-routeros",
    "username": "techmap",
    "password": "..."
  },
  {
    "deviceKey": "unifi-office",
    "address": "192.168.1.1",
    "baseUrl": "https://192.168.1.1",
    "driverId": "unifi",
    "apiKey": "..."
  },
  {
    "deviceKey": "omada-hotel",
    "address": "192.168.0.1",
    "baseUrl": "https://192.168.0.1:8043",
    "driverId": "omada",
    "username": "<Open API client id>",
    "password": "<Open API client secret>",
    "controllerId": "<omadacId>",
    "siteId": "<Omada site id>"
  }
]
```

Every field beyond `deviceKey`, `baseUrl` and `driverId` is optional and depends on the vendor:
MikroTik wants a login, UniFi takes an API key or a login, Omada needs the Open API client id
and secret plus its controller and site ids.

The file is re-read when it changes, so adding a router does not need a restart. A file that
cannot be parsed means "no routers" and keeps the reason, so a bad edit does not stop the
connector doing its ordinary work.

The MeshCentral and connector credentials never appear in this file, and this file's contents
never appear in a queued order, a log line or the API database.

## What a driver may do

Two write actions, and only two:

- **rename**: give a device the router knows a name. On MikroTik that is the comment on the DHCP
  lease carrying the device's MAC address.
- **Wi-Fi**: change one wireless network's SSID and key. On MikroTik the SSID lives on the
  wireless interface and the key on the security profile that interface uses, so both are written.

There is deliberately no "run this command on the router". A narrow surface is what keeps a bug
here from reconfiguring a client's network.

## Drivers

| driver id | device | rename | Wi-Fi | tested against a real device |
| --- | --- | --- | --- | --- |
| `mikrotik-routeros` | MikroTik RouterOS 7+ (REST) | yes | yes | **no** |
| `unifi` | Ubiquiti, through a controller | yes | yes | **no** |
| `omada` | TP-Link Omada, through a controller | yes | **no - reported Unsupported** | **no** |

Omada's Wi-Fi change is not implemented on purpose. On Omada it means handing the controller
back its whole SSID object (the `pskSetting` block and the rest) through a different
authentication scheme, with both a WLAN id and an SSID id in the path. The call is documented in
working scripts, but with no controller to test against, writing it would be guessing at a
client's live wireless configuration. The driver says `Unsupported` and the screen shows that,
which is better than a change that silently does nothing.

Every driver says what it can do, and the executor checks that before calling it. A driver that
cannot do something answers `Unsupported` with a reason rather than failing obscurely.

**None of the write paths has run against a real router.** The request shapes, paths and bodies
are tested against a stand-in that answers the way the vendor's API does. The first run against
a client's router is what confirms them, and until then this feature stays behind the flag.

## Known duplicate

`router_commands` (from the earlier router-management work, `Documentation/17`) has no consumer
in the connector. Device orders ride the signed connector queue instead. Consolidating the two
is a decision for later; nothing here depends on `router_commands`.

## Flag

Off by default, like the remote desktop work. With `REMOTE_DESKTOP_ENABLED` unset the API answers
503 for these routes and the web app shows nothing.
