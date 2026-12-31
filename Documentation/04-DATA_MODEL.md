# Domain Data Model

This is a logical ERD specification. Physical SQL types, naming, indexes, and exact nullable rules must be finalized in migration design and reviewed before execution.

## 1. Core entities
### Identity and tenancy
- `users`: authenticated people.
- `tenants`: isolated customer workspaces. Created by a Platform Operator, or by the person who will own it
  through `create_tenant_for_self()` (one per person, audited; ADR-0034). No INSERT policy and no INSERT
  grant exist for the app role, and no role holds DELETE.
- `tenant_memberships`: user-to-tenant membership, role, status, invitation/activation metadata.
- `roles` / `permissions` or an equivalent controlled role model.
- `audit_events`: append-only security/business activity.

### Business structure
- `customers`: customer organizations managed within a tenant. Each carries the client's
  `mobile` (as typed), `location_text` (an address or a pasted Google Maps link, exactly as
  given), and `latitude`/`longitude` lifted out of that link when it carried them - a pair or
  neither, never one (ADR-0036).
- `projects`: each project belongs to exactly one customer.
- `sites`: physical sites belonging to a customer; projects may associate to multiple sites for that same customer.
- `project_sites`: explicit many-to-many association between projects and sites.
- `locations`: hierarchical places within a site (building/floor/room/rack/area).

### Infrastructure
- `assets`: canonical record for each managed device/asset. The `asset_tag` is the company's own
  sequence, CM-001 onwards, allocated by `next_asset_tag()` and never reissued; the constraint is
  unique per company and the format accepts the older TM- tags as well (ADR-0039). The generated `asset_tag` stays on
  the record and its own page; the lists show the device's address (from
  `ip_addresses`/interfaces, else `discovery_candidates.last_address`) and what the connector
  last observed of it, read from the newest finished `discovery_runs` row and
  `discovery_candidates.last_seen_at` rather than stored on the asset (ADR-0037).
- `asset_types` / `asset_categories`: controlled classification.
- `manufacturers` / `device_models`: the company's own catalogue, seeded on creation with the
  models Compu Mob installs and editable afterwards (ADR-0038). An asset points at a model row
  (`model_id`) or keeps the model as typed (`model_text`), never both.
- `asset_interfaces`: network interfaces/ports on assets.
- `ip_addresses`: addresses assigned to interfaces or explicitly modeled endpoints; include family/version and normalized value.
- `networks` / `network_segments`: documented logical network scopes.
- `vlans`: VLAN identifiers and metadata within the appropriate network context.
- `connections`: physical/logical links between validated endpoints.
- `connection_endpoints`: endpoint representation where a connection has two or more ends.
- `asset_relationships`: non-cable relationships when needed (depends on approved semantics).

### Drawings and operations
- `drawings`: uploaded source drawing metadata.
- `drawing_pages`: page/sheet metadata.
- `diagram_elements`: visual elements linked to canonical entities or explicitly marked as annotation-only.
- `diagram_edges`: visual relationships with provenance/type.
- `attachments`: private object metadata and parent association.
- `work_orders`: assigned operational tasks.
- `work_order_events`: status/history events.
- `maintenance_records`: maintenance activity linked to assets/sites.
- `comments` / `activity_events`: only if needed beyond audit events; avoid duplicating audit semantics.

### Offline and future discovery
- `idempotency_records` or equivalent server-side deduplication ledger.
- `sync_batches` / `sync_operations` if server-side sync visibility is required.
- Future only: `collector_installations`, `discovery_runs`, `discovery_observations`, `discovery_candidates`, `fingerprints`, `monitoring_sources`.

## 2. Key relationships
- Tenant 1—N customers, projects, sites, assets, drawings, work orders.
- Customer 1—N projects and sites.
- Project N—M sites through `project_sites`, constrained so both belong to the same customer.
- Site 1—N locations and site-scoped assets.
- Location 1—N child locations; hierarchy must be acyclic and tenant/site consistent.
- Asset 1—N interfaces.
- Interface 1—N IP assignments over time where history is required.
- Asset/interface endpoints participate in physical/logical connections.
- Drawing 1—N pages; pages contain elements/edges.
- Canonical diagram elements reference domain entities; annotations may exist without a canonical entity.
- Asset 1—N maintenance records and work-order associations.

## 3. Required invariants
1. Every tenant-owned row has a tenant ownership path enforced by database constraints/policies.
2. Cross-tenant foreign-key references are impossible.
3. Project customer and every associated site customer must match.
4. A location cannot be its own ancestor or create a cycle.
5. An asset has one canonical identity; duplicate discovery records do not create accepted duplicate assets automatically.
6. IP addresses are not treated as proof of reachability.
7. Connections reference valid endpoints and have an explicit physical/logical classification.
8. Deleted/archived referenced entities retain understandable historical behavior.
9. Audit events are append-only to application roles; correction is a compensating event, not mutation of history.
10. Tenant ID is not trusted from client input without membership authorization.

## 4. Open schema decisions
- Whether users may belong to multiple tenants in the first release.
- Exact role matrix and custom-role support.
- Asset tag uniqueness scope (tenant-wide or another agreed scope), sequence allocation and deleted-tag reuse policy.
- Whether IP address assignments require temporal history from MVP.
- Detailed connection endpoint model for patch panels, wall outlets, switch ports, and wireless links.
- Soft-delete/archive policy by entity.
- Exact work-order states, assignment model, and SLA fields.

## 6. The connector's control channel (ADR-0038)

Four objects, additive in `20261231070000_connector_control_channel.sql`:

- `connector_command_keys` — the per-connector HMAC key its orders are signed with (`sealed_key`, and `sealed` saying whether it is sealed with the API credential keyring). One row per connector, written once, no update and no delete.
- `connector_commands` — one row per order: `kind` (`scan`, `report`, `restart`, `update`), the exact signed `payload` text (not jsonb: jsonb reorders keys and a signature over a reordered document fails), `status` (`queued`, `delivered`, `succeeded`, `failed`, `expired`), who queued it, when it expires, when it was picked up and what came back (`result_code`, `result_message`).
- `connector_reports` — the diagnostic bundles an agent uploads: `summary` (the numbers a list shows), `payload` (the bundle), `byte_size`, and the `command_id` that asked for it when one did. Capped at 256 KB by the API.
- `connector_releases` — the builds an update may name: `version` (unique), `download_url` (https only), `sha256`, who published it and from which tenant. Not tenant data: every customer runs the same product, so it is readable by any signed-in person and published by an owner or admin.

Rules: a command is addressed to one token and can only be picked up by that token; a queued command that is not picked up before `expires_at` becomes `expired` rather than pending forever; a report is evidence and is never updated; no row here writes to `assets`.

## 7. Migration requirements
- Migrations are ordered, immutable once applied, and reconciled against the target database before deployment.
- Never edit an already-applied migration to change its historical meaning.
- Every migration includes forward verification and a recovery/rollback strategy appropriate to the change.
- Tenant isolation policies and constraints are tested against real PostgreSQL behavior.
