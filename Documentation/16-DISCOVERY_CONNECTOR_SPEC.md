# 16 — Discovery Connector: specification (Phase 3A)

Status: **proposal for review.** Nothing here is implemented against the live API, and no
scan has been run. This document is the thing to argue with before any of it is built.

Related: `01-PRODUCT_CHARTER.md` (Discovery is future roadmap, not Pilot), `02-PRD.md`
(information provenance: documented / observed / simulated), `03-ARCHITECTURE.md`,
`05-SECURITY_RBAC.md`, `06-API_CONTRACT.md`, `10-DELIVERY_ROADMAP.md` (Phase 3 items A–G),
`15-GLOSSARY.md` (Candidate).

Three decisions in §14 were put to the product owner in writing and he said to proceed on
this plan; they are the only ones marked as his. Everything else in that table is a **default
taken on this document's recommendation**, not a decision he made, and each one says to
revisit if it bites. A document that records an owner's approval for things he was never shown
is the kind that gets trusted later and should not be.

---

## 1. What the connector is for

A technician documents a site by hand. The connector exists to reduce that work without
ever pretending it did the work: it observes what is on the network, and everything it
finds arrives as a **Candidate** for a human to accept, merge or reject.

One sentence to hold onto: **the connector observes and reports; it never documents, never
changes a device, and never approves its own findings.**

## 2. What it does

- Runs as a Windows Service on a machine inside (or with a route into) the customer's
  network, and on a schedule the server sets.
- Reads a small, fixed set of SNMP objects from devices in **subnets a human has
  explicitly allowed for that site**.
- Reports what it saw — device identity evidence, interfaces, addresses, neighbours — to
  the TechMap API over an **outbound-only** HTTPS connection.
- Keeps working when the API is unreachable, spooling what it found and sending it later.
- Shows a technician, in the tray, what it is doing right now, when it last succeeded, and
  what is waiting to be sent.

## 3. What it explicitly does not do

| Not this | Why it matters |
| --- | --- |
| No SNMP SET, no configuration change, no firmware, no reboot | A documentation tool that can reconfigure a customer's switch is a liability, not a feature. The code has no write path to a device at all: the SNMP surface is GET/GETNEXT/GETBULK only, enforced at the interface (`ISnmpWalker` has no set method). |
| No inbound connection, no listening port, no port forwarding | The agent dials out; nothing dials in. A customer firewall needs one outbound rule, and the agent is unreachable from the internet. |
| No packet capture, no span port, no passive sniffing | Passive capture would see customer traffic that has nothing to do with documentation. Only addressed SNMP queries are sent. |
| No credential storage on the server | Community strings and SNMPv3 credentials stay on the agent machine, protected with DPAPI. The API never receives them and cannot ask for them. |
| No scanning of the public internet, or of anything outside the allowed subnets | The allowlist is per site, consented to by a person, and enforced on the agent as well as the server. |
| No automatic asset creation | Every finding is a Candidate. Acceptance is a human act, recorded with who and when. |
| No monitoring, alerting or uptime claims | Discovery answers "what is there", not "is it up right now". A device that does not answer SNMP is reported as not answering, not as down. |
| No Zabbix, no topology inference beyond reported neighbours | Later roadmap items, deliberately not in this shape. |

## 4. Vocabulary

- **Agent** — the installed Windows Service. **Tray** — the small UI in the user's session
  that reads the service's state. They are one product, two processes.
- **Site token** — the agent's only credential. Scoped to one site, discovery only.
- **Consent** — a record, made by an authorized person, that this site may be scanned, in
  these subnets, until this date.
- **Run** — one scheduled execution of discovery: a set of subnets, a start and end time.
- **Observation** — one fact the agent saw about one device (its serial, one interface, one
  neighbour). Observations are evidence, not assets.
- **Candidate** — a device the server built from observations, waiting for a person.
- **Documented asset** — an asset a person entered or accepted. Provenance `documented`.

## 5. Shape: Windows Service plus tray

### 5.1 The service

- `TechMap.Connector.Service`, a .NET 8 Windows Service (`Microsoft.Extensions.Hosting.WindowsServices`).
- Runs as a dedicated low-privilege account (`NT SERVICE\TechMapConnector`, D1), not as
  LocalSystem: the agent needs no local administrator rights - it opens outbound TCP 443 and
  UDP 161 and writes to its own program data folder.
- Owns the schedule, the spool, the token, and all network activity. The tray never scans,
  never holds the token, and never talks to the API: it reads a status file and sends
  commands through a local named pipe with an ACL that admits only the interactive user
  group and the service account.
- Single instance, enforced with a named mutex. A second install refuses to start and says
  why, rather than scanning twice.

### 5.2 The tray

- `TechMap.Connector.Tray`, WinForms, `net8.0-windows`, no installer-level privileges.
- Shows: state (idle / scanning / sending / offline), last successful run and its counts,
  spool depth and oldest unsent item, token expiry, last error in plain words, and a
  "Scan now" that asks the service for one run (still bounded by consent).
- Exists because a technician at a customer site cannot read the Windows Event Log
  comfortably, and "is it working" must be answerable in one glance. It is a view of the
  service, never a second implementation of it.

### 5.3 Install, update, uninstall

- Installer ships the service, the tray, and a config file with the API base URL and the
  enrollment code. The enrollment code is short-lived, single-use, and exchanged for a site
  token on first start (see §6).
- Install: one MSI (`connector/installer/`), silent-capable, with two properties - the install
  folder and the service account. It registers and starts the service, puts the tray in the
  Start menu and in the all-users Startup folder, and asks nothing else. It does not enrol the
  machine and does not know the enrollment code; that is the tray's "Enrol this machine...".
- Update: replace binaries, restart the service. The spool and token live in
  `%ProgramData%\TechMap\Connector\` and survive.
- Uninstall removes the service and the binaries; the spool and token are kept unless
  `--purge` is passed (D2), so a reinstall does not lose unsent findings.

### 5.4 Local state

- `settings.json` — API base URL, site id, intervals; no secrets.
- `token.dat` — the site token, DPAPI `LocalMachine` scope. Written only by
  `TechMap.Connector.Service.exe enroll`, which asks for the code with the echo off, never
  accepts it as an argument, and prints the site it enrolled rather than the token. It takes
  `--api https://...` to name the server (written to `settings.json` in the data folder, so
  nothing in Program Files has to be edited) and `--data-dir` for a debugging install. The tray
  offers the same command as "Enrol this machine...", because the person holding the code is
  standing at the machine. Nothing else in the agent writes this file.
- `snmp.json` — SNMP credentials, DPAPI `LocalMachine` scope, per credential profile.
  Written on the machine by `TechMap.Connector.Service.exe snmp-config`, which reads the
  community string with the echo off, never accepts it as an argument, and never prints it.
  No API route hands a credential over, because the API never receives one.
- `spool/` — unsent runs and observations, plus `spool/state.json` with counters.
- `logs/` — rolling text logs, 14 days, no credentials, no community strings, no payload
  bodies above debug level.

## 6. The site token

### 6.1 What it is

An opaque random credential, 32 bytes from a CSPRNG, base64url, prefixed `tm_site_` so it
is recognisable in a log or a support ticket without being usable. It is not a JWT: it
carries no claims, so nothing about it can be read by whoever holds it, and revocation is
a database row rather than a waiting game.

Server side it is stored as `sha256(token)` with a lookup prefix, never in plaintext. The
row records: tenant, site, label ("Front desk PC, HQ"), created_at, created_by,
expires_at, rotated_from, revoked_at, revoked_by, last_seen_at, last_seen_ip.

### 6.2 Issuance

1. An **owner or admin** of the tenant opens the site's Connector panel and asks for an
   enrollment code. A technician cannot: issuing a code is how an agent gets placed on a
   site, and that is the owner's decision (decided by the product owner, Dec 2026).
2. The server creates a single-use code valid for **24 hours** (8 characters, unambiguous
   alphabet, rate-limited per site) and shows it once. Twenty-four hours rather than
   minutes because the person issuing it is rarely the person standing at the machine: a
   code that dies before the technician arrives just moves the problem to a phone call.
3. The technician types it into the installer. The agent calls
   `POST /api/v1/connector/enroll` with the code, its machine name and its version, and
   receives the site token. The code is consumed in the same transaction.
4. The token is written to `token.dat` with DPAPI and never displayed again — not in the
   tray, not in logs, not in the API's own responses.

**Decided (owner/admin, 24 hours).** The code is consumed by the enroll call in the same
transaction that creates the token, so a code cannot be replayed; an unused code simply
expires.

### 6.3 Rotation

- Scheduled: the token expires after 90 days (D4). At 30 days remaining the
  handshake response carries `tokenRotateBefore`, the tray shows a warning, and the service
  rotates on its own next successful handshake: `POST /api/v1/connector/token/rotate` with
  the current token returns a new one, and the old row keeps a 24-hour overlap window so a
  run already in flight does not fail mid-send.
- Manual: an owner can rotate from the web app at any time; the overlap window is the same.
- The response to a rotate request is the only time a token is ever in a response body, and
  the API logs that it happened without logging the value.

### 6.4 Revocation

- An owner revokes from the web app: `revoked_at` is set, and every connector endpoint
  answers `401 TOKEN_REVOKED` from the next request.
- The agent treats `TOKEN_REVOKED` as terminal: it stops scanning, stops sending, keeps the
  spool, and the tray says "This agent's access was removed. Ask an owner for a new
  enrollment code." It does not retry, and it does not delete evidence.
- Revocation also happens automatically when the site is archived, the tenant is suspended,
  or the token has been unused for 90 days.

### 6.5 Scope of the credential

- A site token authenticates **only** `/api/v1/connector/*`. It is rejected by every other
  route, including the site it belongs to.
- A user access token is rejected by `/api/v1/connector/*`. The two guards are separate
  code paths, so a mistake in one cannot widen the other.
- A site token can: read its own scan plan and consent, report runs and observations, send
  heartbeats, rotate itself. It cannot: read assets, customers, documents, members or
  reports, change anything, or name another site.

## 7. The outbound HTTPS contract

All endpoints are under `/api/v1/connector`, `Authorization: Bearer tm_site_…`,
`Content-Type: application/json`, TLS 1.2+, certificate validation on, no pinning in v1
(D5: no pinning in v1, because pinning breaks on certificate rotation and on TLS-inspecting
proxies, and a customer proxy is common enough that pinning by default would make the agent
look broken).

`Idempotency-Key` is required on every POST. The agent uses a stable key per unit of work
(run id, batch id), so a retry after a timeout cannot double-count. Enroll is the one
exception: it is the call that obtains the token, so it carries neither a bearer token nor an
idempotency key, and it is never retried (§7.1).

Every successful response is wrapped in a `data` property (`{ "data": { … } }`), and every
error in `error` (`{ "error": { "code", "message" } }`); the shapes below are what sits inside
`data`.

### 7.1 `POST /connector/enroll`

Request: `{ code, machineName, agentVersion, osVersion }`
Response `201`: `{ siteId, siteName, token, tokenExpiresAt }`
Errors: `400 CODE_INVALID`, `409 CODE_USED`, `429` (rate-limited), `404` (unknown site).

No bearer token, no idempotency key, and no retry: the server consumes the code in the same
transaction that mints the token, so a second attempt after a lost reply would answer
`CODE_USED` while a token exists. The agent fails fast instead and tells the person to ask for
a new code. Each failure is reported in one sentence a technician can act on (wrong code, code
already used, server unreachable), never as a stack trace.

### 7.2 `POST /connector/handshake`

Request: `{ agentVersion, spoolDepth, lastRunAt }`
Response `200`:

```json
{
  "apiVersion": 1,
  "serverTime": "2026-12-24T11:00:00Z",
  "site": { "id": "…", "name": "Cairo HQ", "tenantName": "Nile Logistics" },
  "tokenExpiresAt": "2027-03-24T11:00:00Z",
  "consent": {
    "id": "…",
    "grantedBy": "Mo Maged",
    "grantedAt": "2026-12-20T09:00:00Z",
    "expiresAt": "2027-06-20T09:00:00Z",
    "subnets": ["10.20.30.0/24", "10.20.40.0/24"],
    "scanWindow": { "fromLocal": "20:00", "toLocal": "06:00", "timeZone": "Africa/Cairo" }
  },
  "snmpV2cAllowed": false,
  "limits": { "maxSubnetPrefix": 22, "maxDevicesPerRun": 2000, "maxObservationsPerRequest": 500 }
}
```

`consent: null` means no valid consent: the agent must not scan, and says so.
`snmpV2cAllowed` is false unless an admin turned v2c on for this tenant (D7): an agent holding
a v2c credential refuses the run rather than using a protocol the tenant does not permit.

### 7.3 `POST /connector/runs`

Request:

```json
{
  "runId": "9f1c…-guid generated by the agent",
  "startedAt": "2026-12-24T20:00:03Z",
  "finishedAt": "2026-12-24T20:11:47Z",
  "agentVersion": "1.0.0",
  "consentId": "…",
  "subnets": ["10.20.30.0/24"],
  "stats": { "hostsProbed": 254, "hostsResponding": 41, "devicesIdentified": 38, "errors": 3 },
  "gaps": [{ "kind": "spool_dropped", "count": 12, "oldestDroppedAt": "2026-12-18T20:00:00Z" }]
}
```

Response `201` (or `200` if this `runId` is already known, which is how a retry settles).
`409 CONSENT_EXPIRED` if the consent lapsed between handshake and send: the run is refused,
kept locally, and the tray says a person has to renew it.

### 7.4 `POST /connector/runs/{runId}/observations`

Batch, at most `maxObservationsPerRequest` items and 1 MB:

```json
{
  "batchId": "…",
  "observations": [
    {
      "observationKey": "sha256 of (runId, deviceKey, kind, field)",
      "kind": "device",
      "deviceKey": "mac:00:1c:0e:aa:bb:cc",
      "observedAt": "2026-12-24T20:04:11Z",
      "source": { "address": "10.20.30.2", "snmpVersion": "2c", "sysObjectId": "1.3.6.1.4.1.9.1.1208" },
      "fields": {
        "sysName": "hq-core-sw-01",
        "sysDescr": "Cisco IOS Software, C2960S Software …",
        "chassisSerial": "FOC1234X5YZ",
        "vendor": "Cisco",
        "model": "WS-C2960S-48TS-L"
      }
    },
    {
      "observationKey": "…",
      "kind": "interface",
      "deviceKey": "mac:00:1c:0e:aa:bb:cc",
      "fields": { "index": 10101, "name": "GigabitEthernet0/1", "mac": "00:1c:0e:aa:bb:01", "operStatus": "up", "speedBps": 1000000000 }
    },
    {
      "observationKey": "…",
      "kind": "neighbour",
      "deviceKey": "mac:00:1c:0e:aa:bb:cc",
      "fields": { "localPort": "GigabitEthernet0/24", "remoteChassisId": "00:1c:0e:aa:bb:cc", "remotePortId": "Gi0/1", "protocol": "lldp" }
    }
  ]
}
```

Response `200`: `{ "accepted": 480, "rejected": 20, "rejectedKeys": ["…"], "candidateIds": ["…"] }`.
A rejected observation is one the server could not use (unknown kind, unparsable field); it
is not retried, and it is counted in the run's stats so a technician can see that the agent
and the server disagree about a payload.

### 7.5 `POST /connector/heartbeat`

Every 15 minutes: `{ state, spoolDepth, oldestSpooledAt, lastRunAt, lastErrorCode, agentVersion }`.
Response `200` with `{ scanRequested: false, rotateNow: false }` so the server can ask for a
run or a rotation without the agent polling for instructions separately.

### 7.6 Retry and backoff

| Response | Agent behaviour |
| --- | --- |
| `200/201` | Success. Remove from spool. |
| `401 TOKEN_REVOKED`, `401 TOKEN_EXPIRED` | Terminal. Stop. Keep the spool. Tray explains. |
| `409 CONSENT_EXPIRED` | Stop scanning, keep the run, wait for a new consent; retry the send after the next successful handshake. |
| `429` | Honour `Retry-After` (default 60 s), back off exponentially after that. |
| `5xx`, timeout, connection failure | Retry with exponential backoff and jitter: 1 s, 2 s, 4 s … capped at 5 minutes, indefinitely, while the spool has room. |
| `400`, `422` | The payload is wrong. Do not retry that batch; mark it failed, keep it for inspection, record the error code, continue with the next batch. A bug must not wedge the queue. |
| `413` | Split the batch and retry once; if it still fails, mark failed. |

### 7.7 When the API is unreachable for days

- The spool is a bounded FIFO: default 200,000 observations or 500 MB, whichever comes
  first, and it keeps the newest. When it overflows, the oldest observations are dropped and
  a `gap` record is kept, which travels with the next run so the server can say "this run
  covers less than it should" rather than silently presenting a hole as complete coverage.
- Runs are sent oldest first, so the server sees time in order.
- Nothing expires locally for 14 days; after that, unsent observations older than 14 days
  are dropped with a gap record. The window is 14 days (D6), because a site whose agent has
  not reached the API for two weeks has a different problem.
- The tray shows "Offline since …, 3 runs waiting (oldest 2 days)" rather than a spinner.
- Reconnection sends handshake first, then runs in order. Every send is idempotent, so a
  connection that dies mid-send costs a retry, not a duplicate.

### 7.8 Clock and version

- The agent uses `serverTime` from the handshake to correct its own clock for `observedAt`
  reporting, and includes both its raw clock and the offset in the run. A wrong local clock
  must not become a wrong fact about when something was seen.
- `apiVersion` is exchanged; the server refuses an agent it does not know with
  `426 UPGRADE_REQUIRED`, and the tray says so in words ("this agent is too old for the
  server; install the current version").

## 8. SNMP read-only discovery

### 8.1 Protocol and safety

- SNMP **v3 (authPriv, SHA-256 + AES-128)** preferred. **v2c is off by default** and an admin
  turns it on **for one tenant at a time** (decided by the product owner, Dec 2026), because
  most cameras and small switches only speak it and refusing it outright would leave those
  devices undocumented. The setting is visible in the web app next to the site's consent, so
  nobody has to guess why a device answers nothing.
- GET / GETNEXT / GETBULK only. No SET anywhere in the code, at any layer.
- Per-device timeout 1.5 s, 2 retries, then "no answer" — which is a finding, not an error.
- Concurrency cap 20 devices, and a global packet rate cap of 50 per second, so a scan
  cannot look like an attack to the customer's IDS.
- Subnet scope comes from the consent, is re-checked per target, and is capped at /22.
  Addresses learned from LLDP or ARP are **reported, never scanned**.
- The agent refuses to start a run whose consent has expired, whose subnets do not cover
  every target, or whose scan window does not include "now" when a window is set.

### 8.2 The objects it reads

| Purpose | MIB / OID | Notes |
| --- | --- | --- |
| Identity | `SNMPv2-MIB::sysDescr.0` (1.3.6.1.2.1.1.1), `sysObjectID.0`, `sysName.0`, `sysUpTime.0` | The base of every identification. |
| Interfaces | `IF-MIB::ifTable` (1.3.6.1.2.1.2.2): `ifIndex`, `ifDescr`, `ifType`, `ifPhysAddress`, `ifOperStatus`, `ifSpeed`; `ifXTable` (1.3.6.1.2.1.31.1.1.1): `ifName`, `ifHighSpeed` | Physical interfaces only; loopback and tunnels are recorded as `ignored` rather than dropped, so a technician can see why. |
| Addresses | `IP-MIB::ipAdEntAddr` (1.3.6.1.2.1.4.20.1.1), `ipAdEntIfIndex`; `ipAddressTable` where present | Address to interface mapping. |
| ARP | `IP-MIB::ipNetToMediaPhysAddress` (1.3.6.1.2.1.4.22.1.2) | Who the device has seen on its own subnet. Evidence, not an asset list. |
| Bridge / FDB | `BRIDGE-MIB::dot1dTpFdbAddress` (1.3.6.1.2.1.17.4.3.1.1), `dot1dTpFdbPort`, `dot1dBasePortIfIndex` | Which MAC is behind which port on a switch. |
| LLDP | `LLDP-MIB::lldpRemChassisId` (1.0.8802.1.1.2.1.4.1.1.5), `lldpRemPortId`, `lldpRemSysName`, `lldpRemPortDesc` | Real neighbour relationships, where LLDP is enabled. CDP is **not** read (Cisco-proprietary; D8). |
| Chassis serial | `ENTITY-MIB::entPhysicalSerialNum` (1.3.6.1.2.1.47.1.1.1.1.11) filtered to `entPhysicalClass = chassis(3)` | The single most reliable identifier when it exists. |
| Vendor / model | `entPhysicalModelName`, `entPhysicalVendorType`, plus `sysObjectID` mapped through a small vendor table | `sysObjectID` prefix 1.3.6.1.4.1.9 = Cisco, .311 = Microsoft, .41112 = Ubiquiti, .6889 = HPE/Aruba, .4526 = Netgear, .8072 = Net-SNMP (Linux host). |

Every one of these is optional. A device that answers only `sysDescr` is reported with what
it answered; a device that answers nothing is reported as "no answer at this address",
which is itself useful (something is there or the address is unused).

### 8.3 How a device is identified

In order, and the first that succeeds names the device:

1. **Chassis serial** (`entPhysicalSerialNum` for the chassis). Strongest: survives a
   re-address and a rename.
2. **Chassis MAC** — the lowest non-virtual `ifPhysAddress`, normalised to lower-case
   colon-separated. Also the LLDP chassis id when it is a MAC.
3. **Fingerprint** — `sysObjectID` + a normalised `sysDescr` (version numbers stripped).
   Says "a Cisco 2960S", not "this particular one".
4. **Address only** — nothing above answered. The device is reported as
   `unidentified@10.20.30.57` and is explicitly not matched to anything.

The `deviceKey` in an observation is the strongest available: `serial:…`, `mac:…`, or
`addr:…`. Confidence is carried with it, so the server never treats a fingerprint as equal
to a serial.

## 9. Matching: from observation to a person's decision

### 9.1 Rules, in order

1. **Serial, exact, case-insensitive, trimmed** → the documented asset with that serial.
   Match strength: certain.
2. **MAC, exact, normalised** → the asset with that interface MAC. Certain.
3. **Name, exact, case-insensitive** (`sysName` vs asset name or asset tag) → *suggestion
   only*, never a match, because two sites can both have a switch called `sw-01`.
4. **Fingerprint** → suggestion of a model, never an identity.

A candidate that matches nothing is `new`. One that matches a documented asset with fields
that disagree is `conflicting`. One that matched before and has not been seen for 30 days is
`stale` (D9: 30 days unseen).

### 9.2 The pending approval record

```json
{
  "id": "…",
  "siteId": "…",
  "runId": "…",
  "state": "conflicting",
  "deviceKey": "mac:00:1c:0e:aa:bb:cc",
  "observedAt": "2026-12-24T20:04:11Z",
  "confidence": "certain",
  "matchedAssetId": "…",
  "proposed": {
    "assetTag": null,
    "name": "hq-core-sw-01",
    "manufacturer": "Cisco",
    "model": "WS-C2960S-48TS-L",
    "serialNumber": "FOC1234X5YZ",
    "interfaces": [
      { "name": "GigabitEthernet0/1", "mac": "00:1c:0e:aa:bb:01", "addresses": ["10.20.30.2"] }
    ]
  },
  "diff": [
    { "field": "serialNumber", "documented": null, "observed": "FOC1234X5YZ", "action": "add" },
    { "field": "model", "documented": "C2960", "observed": "WS-C2960S-48TS-L", "action": "change" },
    { "field": "interfaces", "documented": 12, "observed": 14, "action": "add", "detail": ["Gi0/49", "Gi0/50"] }
  ],
  "alternatives": [{ "assetId": "…", "assetTag": "SW-014", "reason": "same site, similar model" }],
  "evidence": { "address": "10.20.30.2", "sysObjectId": "1.3.6.1.4.1.9.1.1208", "observations": 41 }
}
```

The person's choices, each one audited: **accept as a new asset** (creates an asset with
provenance `observed`, then the person is recorded as having accepted it), **merge into the
matched asset** (applies only the diff lines the person ticks, one audit event per field),
**reject** (the candidate is closed with a reason, and the same device is not offered again
for 90 days), **defer** (hidden until a date).

Rules that keep this honest:
- Nothing in a candidate is ever written to a documented asset without a person ticking it.
- A field a person edited by hand is `documented` and is never overwritten by a later
  observation; it can only be re-proposed as a diff, with the history visible.
- Interfaces are matched by MAC first, then by name. A new interface is added; a missing one
  is proposed for archival, never deleted (no delete grants exist — D-15a).
- The diff is computed on the server from stored observations, so the same evidence always
  produces the same proposal.

## 10. The consent record

**Simplified on the owner's instruction, Dec 2026.** What follows in this section is the
original design: a one-year record with renewal, a stored statement and a revocation flow. The
product owner asked for the ceremony to go and the gate to stay, so what ships is one line on
the site - `discovery_allowed_at`, set when the client agreed, with the ranges the agent may
walk beside it. No renewal, no expiry countdown, no stored statement.

The parts that survive, and why:

- **The gate.** No `discovery_allowed_at` means no scan: the handshake returns no consent and
  the run endpoint refuses with `409 CONSENT_EXPIRED`. Taking the tick away stops the next
  scan, not the one after.
- **The ranges.** `discovery_subnets` on the site. An agent that does not know what it may
  walk cannot walk anything, and a scan that guesses is what the permission exists to prevent.
- **Who may set it.** Owner or admin only; a technician cannot allow a scan on the client's
  behalf.

The section below is kept as the record of what was designed and what was dropped, not as a
description of the code.

---

Scanning a customer's network needs permission that is visible, specific and expiring.

| Field | Meaning |
| --- | --- |
| `id`, `tenantId`, `siteId` | What this consent covers. |
| `grantedByUserId`, `grantedAt` | The person, by name, who allowed it. Must hold `site:update`. |
| `expiresAt` | Required, **one year** from the grant (decided by the product owner, Dec 2026). Renewal is a confirmation of the same terms, recorded as a new consent row with the person who confirmed it, not an edit of the old one. |
| `subnets` | The exact ranges allowed. Adding a range is a new consent. |
| `scanWindow` | Optional local-time window, so a scan does not run during a customer's trading hours. |
| `statement` | The text the person agreed to, stored verbatim with the record. |
| `revokedAt`, `revokedBy` | Revocation is immediate and does not need the agent's cooperation. |

- The agent cannot scan without a consent row that covers the subnet and has not expired.
  The check happens on the agent **and** on the server: the server refuses a run whose
  consent lapsed, so a stale agent cache cannot keep scanning.
- The consent is shown in the web app on the site, and in the tray in one line: "Allowed by
  Mo Maged until 20 Jun 2027, 10.20.30.0/24 and 10.20.40.0/24".
- **The expiry is visible to the client**, not only to us: the site report carries the
  consent that covers the site and the date it runs out (decided by the product owner, Dec
  2026). A client reading a report about their own network should be able to see who allowed
  the discovery and until when. This is a requirement on the report, and it lands with Phase
  3C, when consents exist to print.
- Revoking consent stops the next run, and the tray says the customer withdrew permission.

## 11. Failure modes a technician will actually hit

| What they see | What is really happening | What the agent does | What the tray says |
| --- | --- | --- | --- |
| A site finds nothing, all hosts "no answer" | SNMP blocked by an ACL, or a guest/client-isolated VLAN | Records "no answer" per address; the run is still reported | "41 addresses probed, 0 answered. SNMP is probably blocked by a firewall rule or the devices are on a client-isolated VLAN." |
| "Authentication failed" on every device | Wrong community string, or v3 credentials mismatch | Marks each device `auth_failed`, does not retry in a loop | "The devices refused the SNMP credentials. Check the community string or the v3 user." |
| "Timed out" on some devices only | Device rate-limits or has SNMP disabled | Retries twice, then reports `timeout` | "12 devices did not answer. Some devices have SNMP turned off." |
| Everything works, nothing appears in the app | Token revoked, or the site is archived | Stops; keeps spool | "This agent's access was removed. Ask an owner for a new enrollment code." |
| Runs pile up, nothing sends | Proxy or firewall blocks 443, or the API is down | Backs off to 5 minutes, keeps spooling | "Offline since Tuesday 21:14, 3 runs waiting. The API could not be reached." |
| "This agent is too old" | Server raised `apiVersion` | Stops sending | "Install the current connector version." |
| Scan refuses to start | No consent, expired consent, or outside the scan window | Refuses, with the reason | "No permission to scan this site. Ask an owner to allow discovery." |
| Scan refuses one subnet | Target outside the consented ranges | Skips it, reports why | "10.20.50.0/24 is not in the allowed ranges, so it was not scanned." |
| Duplicate devices in the app | Two agents on the same site, or a device answering on two addresses | Both runs report; the server dedupes on `deviceKey` | "Another agent reported this site 4 minutes ago." |
| Times are wrong by hours | The PC's clock is wrong | Corrects with `serverTime`, reports the offset | "This computer's clock is 2h 14m off. Times were corrected from the server." |
| Service not running | Crash, or the machine was rebuilt | Nothing; the tray shows the service as stopped | "The connector service is not running. Start it, or reinstall." |
| Laptop asleep at scan time | Scheduled task never fired | Runs on next wake if within the window, else skips | "The last run was skipped because the computer was asleep." |
| Tray says nothing at all | Tray started as a different user than the service ACL allows | Pipe connection refused; tray shows "cannot reach the service" | "The connector service did not answer. It may be stopped." |

Each of these is a test in the Core project where it can be (credential failure, no answer,
consent refusal, spool overflow, backoff), and a scripted manual check where it cannot
(the tray, the installer, a sleeping laptop).

## 12. Proposed server-side additions (not migrated)

Tables, all tenant-scoped with RLS, no DELETE grants (consistent with D-15a):

- `connector_tokens` — the hashed site token, its site, expiry, rotation chain, last seen.
- `discovery_consents` — §10.
- `discovery_runs` — one row per run: times, stats, gaps, consent it ran under.
- `discovery_observations` — append-only evidence, keyed by `(run_id, observation_key)`
  unique, so a retried batch is a no-op.
- `discovery_candidates` — the device, its state, its matched asset, its confidence.
- `discovery_candidate_diffs` — the field-level proposal a person decides on.
- `connector_heartbeats` — last state per agent, for the site's Connector panel.

New permissions: `discovery:read`, `discovery:approve` (owner/admin by default), and
`site:update` remains what gates issuing a code and granting consent.

## 13. Security summary

- A stolen laptop yields a DPAPI-protected token that only works for discovery on one site,
  can be revoked in one click, and yields no read access to anything else.
- A stolen token in transit is not usable without TLS; a token in a log is recognisable by
  its `tm_site_` prefix and revocable.
- A malicious SNMP responder can lie about its serial and MAC. That is why findings are
  candidates, not assets, and why a person sees the evidence (address, sysObjectID, count of
  observations) next to the claim.
- The agent is a potential pivot into a customer network, so it makes no inbound connections
  and runs with no local administrator rights. It reads SNMP and writes to its own folder.
- Community strings never leave the machine, so a breach of the API is not a breach of the
  customer's device credentials.

## 14. Decisions and defaults

**Decided by the product owner (three).** He was shown these three in writing and said to
proceed on this plan. They are the only entries in this table he has actually seen.

**Defaults taken on recommendation (nine).** Nobody decided these. They are what this document
proposes so that building can start, and they are listed so they are visible rather than
buried in the body — revisit any of them if it bites.

| Id | Question | Status and answer |
| --- | --- | --- |
| D1 | Service account: LocalSystem or dedicated? | **Default:** dedicated `NT SERVICE\TechMapConnector`, no administrator rights. Revisit if the installer turns out to need more. |
| D2 | Uninstall keeps the spool and token? | **Default:** keep unless `--purge` is passed. Revisit if a customer objects to data surviving an uninstall. |
| **D3** | Who may issue an enrollment code? | **Decided by the owner:** owner or admin only, single-use code, valid **24 hours**. |
| D4 | Token lifetime | **Default:** 90 days, auto-rotated with a 24-hour overlap. |
| D5 | Certificate pinning | **Default:** no pinning in v1; TLS 1.2+ and certificate validation only. |
| D6 | Local retention when offline | **Default:** 14 days, newest kept, gaps recorded. |
| **D7** | Allow SNMP v2c at all | **Decided by the owner:** allowed, off by default, enabled per tenant by an admin. |
| D8 | Read CDP as well as LLDP | **Default:** not in v1; behind a flag if a site turns out to be CDP-only. |
| D9 | When is a candidate stale | **Default:** 30 days unseen. |
| **D10** | Consent maximum duration | **Decided by the owner:** one year, renewed by confirmation, expiry shown to the client. |
| D11 | Bulk acceptance of candidates | **Default:** not in v1; one candidate at a time. |
| D12 | Scan during business hours | **Default:** allowed, with an optional window per consent. |

Recorded here so it is not raised again: the product owner **declined** any change to Vercel
two-factor authentication. That is not a connector decision and nothing in this document
depends on it.

## 15. Acceptance criteria for the next two phases

**Phase 3B (collector)** — the agent runs as a service on a Windows VM, with a fake API and a
fake SNMP walker: a run produces observations, they spool, they send, and the tray shows each
state. No real network is scanned.

**Phase 3C (ingestion)** — with the real API: a run with observations creates candidates, a
person accepts one and gets an asset with `observed` provenance and an audit trail naming
them, a merge applies only the ticked fields, a rejected candidate does not come back for 90
days, and a revoked token stops an agent within one heartbeat. Plus the three decided rules:
an enrollment code is issued by an owner or admin only and stops working after 24 hours; a
tenant with v2c switched off refuses a v2c credential rather than quietly accepting it; and a
site report shows the consent that covers it and the date it expires.

Nothing in Phase 3B or 3C changes a device, and nothing creates an asset without a person.
