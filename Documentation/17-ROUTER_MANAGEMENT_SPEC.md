# 17 — Router Management: design (driver matrix, command contract, schedules)

Status: **implemented skeleton** — the migration, the connector C# contract/skeleton
driver and the API module are in the repo. The connector-side execution loop (the
part that talks HTTP to a device) and the web UI for the new endpoints are the next
phase, built from this contract.

Related: `16-DISCOVERY_CONNECTOR_SPEC.md` (the connector's rule that it never
changes a device), `04-DATA_MODEL.md`, `05-SECURITY_RBAC.md`, the migration
`infrastructure/supabase/migrations/20261227120000_router_management.sql`.

The product decision this implements: router management runs through the
**connector local agent** (the Windows service on the customer's network), not
through TR-069/ACS or vendor cloud APIs. The web/API only queues commands; the
connector executes them against the device, and the result lands back on the
command row.

## 1. Vocabulary

| Term | Meaning |
| --- | --- |
| router device | a row in `router_managed_devices`: the registry entry for a router the tenant has decided to manage (vendor, model, firmware, base URL, driver id). |
| driver | a C# `IRouterDriver` implementation, one per vendor family (`huawei-hg`, `zte-zxhn`, `tplink-vdsl`, `ont-tr069`, `cpe-hilink`, `cpe-zte-goform`, `mesh-cloud`). The registry maps the stored `driver` id to one. |
| capability | a flag a driver claims: `info_read`, `reboot`, `wifi_read`, `wifi_write`. Nothing is assumed; the executor and the API check the same flags before an action runs. |
| command | a `router_commands` row: an action queued against a device (`info.get`, `reboot`, `wifi.set`, `wifi.get`) with an idempotency key, and a status (`queued`, `running`, `succeeded`, `failed`, `unsupported`, `cancelled`). |
| schedule | a `router_schedules` row: a repeat of `reboot` for one device, with a cron, a timezone and an enabled flag. |

## 2. The deviation from the discovery spec, and why

`16-DISCOVERY_CONNECTOR_SPEC.md` says the connector never changes a device. This
feature deliberately breaks that rule, so it is gated harder:

- The API never receives device credentials. Admin username/password (and WiFi
  passwords when the driver writes them) are stored on the connector machine,
  behind DPAPI, like the SNMP credentials. The API can only name an action and a
  payload of non-secret values.
- `reboot` and `wifi.set` are the only actions that change a device. The API
  requires `confirm: true` on the request, so a requester has to say so
  explicitly.
- Every command row records `requested_by`, `requested_at`, and the result/error
  after the connector runs it; the audit trail covers who asked what.

## 3. The database (migration `20261227120000_router_management.sql`)

- `router_managed_devices` — `id, tenant_id, site_id, device_key, address, mac_address, vendor, model, firmware_version, base_url, driver, capabilities (jsonb), state`. Unique on `(tenant_id, site_id, device_key)`. RLS + grants follow the other tables (select/insert/update for `authenticated`, no delete).
- `router_commands` — `id, tenant_id, site_id, device_id, idempotency_key (unique per tenant), action, payload (jsonb), status, requested_by, requested_at, started_at, finished_at, result (jsonb), error`. Statuses: `queued, running, succeeded, failed, unsupported, cancelled`.
- `router_schedules` — `id, tenant_id, site_id, device_id, action ('reboot' only), cron, timezone, enabled, last_run_at, next_run_at, created_by, created_at, updated_at`.

Capability keys in the jsonb: `info_read`, `reboot`, `wifi_read`, `wifi_write`.

## 4. The connector contract (C# in `TechMap.Connector.Core/RouterManagement/`)

- `IRouterDriver` — `Id`, `ProbeAsync(RouterTarget)`, `GetCapabilitiesAsync(RouterSession)`, `GetInfoAsync(RouterSession)`, `ExecuteAsync(RouterCommand, RouterSession)`.
- `RouterTarget` — device key, address, mac, vendor, model, base URL, driver id.
- `RouterSession` — a target plus its `HttpClient`.
- `RouterCommand` / `RouterCommandResult` / `RouterCommandStatus` — the command and its outcome.
- `RouterCapabilities` / `RouterCapability` flags (`None, InfoRead, Reboot, WifiRead, WifiWrite`).
- `RouterDriverRegistry` — registers drivers by id and pre-registers the skeleton drivers.
- `HuaweiHg630V2Driver` — the first driver skeleton: identity from the registry row, capabilities `info_read` only, `info.get` runnable, everything else `Unsupported`.
- `RouterCommandExecutor` — finds the target, resolves the driver, checks the capability for the action, then runs it. Unknown device → `NotFound`; capability missing → `Unsupported`.

The skeleton driver intentionally does not yet do HTTP fingerprinting or write
actions; those arrive with the canary tests (see the design notes in the driver).

## 5. The API (`/api/v1/router-management`, guard `AuthGuard`)

Permission resource `router`: read for every role in the tenant; create (queue a
command or create a schedule) for owner/admin/engineer only.

- `GET /router-management/devices?siteId=` — devices of the site.
- `GET /router-management/devices/:deviceId` — one device.
- `POST /router-management/commands` body `{ deviceId, action, payload?, idempotencyKey?, confirm? }`. The action must be supported by the device's driver capabilities (`ConflictException` otherwise). `reboot` and `wifi.set` require `confirm: true`.
- `GET /router-management/commands?siteId=` and `GET /router-management/commands/:commandId`.
- `GET /router-management/schedules?siteId=` and `POST /router-management/schedules` body `{ deviceId, cron, timezone?, enabled? }`.

Idempotency: an explicit `idempotencyKey` returns the existing command; otherwise a
uuid is generated.

## 6. Web

A "Router management" screen on the site, listing the devices with their driver,
capability flags and actions, with confirm prompts for `reboot`/`wifi.set`. The
page is the next phase; the data comes from the endpoints above.
