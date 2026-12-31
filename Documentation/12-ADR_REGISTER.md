# Architecture Decision Records (ADR) Register

## ADR-0001 — Product identity and ownership
**Decision:** Product name is TechMap; it is a Compu Mob product.  
**Status:** Accepted.

## ADR-0002 — Web/PWA delivery
**Decision:** Deliver as a web application with installable PWA and offline synchronization.  
**Status:** Accepted.

## ADR-0003 — Tenant isolation
**Decision:** Tenant isolation must be enforced at database/RLS and server/API layers; UI filtering is insufficient.  
**Status:** Accepted.

## ADR-0004 — Canonical asset identity
**Decision:** Each managed device is represented as a canonical asset with location and explicit relationships.  
**Status:** Accepted.

## ADR-0005 — Diagram-to-domain linkage
**Decision:** Editable drawings/diagrams should reference canonical records where possible, rather than becoming an independent source of truth.  
**Status:** Accepted.

## ADR-0006 — Provenance separation
**Decision:** Documented, Observed, and Simulated information must remain distinguishable. Simulation is not monitoring.  
**Status:** Accepted.

## ADR-0007 — Device credential handling
**Decision:** Do not store customer device administrator passwords in the initial product baseline.  
**Status:** Accepted.

## ADR-0008 — Offline operation model
**Decision:** Use durable local storage and an outbox with UUID/idempotency and explicit conflict handling.  
**Status:** Accepted.

## ADR-0009 — Pilot scope exclusions
**Decision:** No ERP/full inventory, client portal, VMS/NVR operation, automatic device configuration, live discovery, or packet-level simulation in Pilot.  
**Status:** Accepted for Pilot.

## ADR-0010 — Future discovery collector
**Decision:** Future discovery uses a Windows Service Collector only. It may run inside the customer network or on a Compu Mob server according to customer deployment choice.  
**Status:** Accepted for future roadmap; not Pilot implementation authorization.

## ADR-0011 — Candidate review
**Decision:** Newly discovered devices enter a Candidate state and require human review before becoming accepted assets.  
**Status:** Accepted for future discovery.

## ADR-0012 — Read-only monitoring integration
**Decision:** Zabbix integration is planned as read-only.  
**Status:** Accepted for future roadmap.

## ADR-0013 — Project and site relationship (D-20, taken 2026-12-23)
**Decision:** A project belongs to one customer and one tenant; a site keeps its single customer; the two are joined many-to-many through `project_sites`, which carries the customer on both composite keys so a cross-customer link cannot exist.
**Status:** Taken by the build for Phase 2 slice A, pending product-owner review. Revisitable.
**Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_A_STRUCTURE.md` (ADR-P2-001).

## ADR-0014 — Location hierarchy (D-05, taken 2026-12-23)
**Decision:** One `locations` table per site with a self-referencing `parent_id`, a descriptive `kind`, a parent that must live in the same site and tenant, a trigger that refuses cycles, and a cap of eight levels.
**Status:** Taken by the build for Phase 2 slice A, pending product-owner review. Revisitable.
**Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_A_STRUCTURE.md` (ADR-P2-002).

## ADR-0015 — Project and location permissions
**Decision:** Projects and locations use the ADR-P0-011 matrix unchanged.
**Status:** Taken by the build for Phase 2 slice A, pending product-owner review.
**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-012.

## ADR-0016 — Asset tags (D-04, taken 2026-12-23)
**Decision:** one database sequence, `TM-` plus six digits, allocated by the column default, unique and immutable, never reused.
**Status:** Taken by the build for Phase 2 slice B, pending product-owner review. Revisitable.
**Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_B_INVENTORY.md` (ADR-P2-004).

## ADR-0017 — Address storage (D-06, taken 2026-12-23)
**Decision:** addresses are Postgres `inet`, unique per interface, with the family derived by the database; an interface holds many addresses from day one.
**Status:** Taken by the build for Phase 2 slice B, pending product-owner review. Revisitable.
**Record:** `ADR_SLICE_B_INVENTORY.md` (ADR-P2-005).

## ADR-0018 — Address assignment history (D-07, taken 2026-12-23)
**Decision:** current assignment only; no temporal history in the MVP, with the audit trail as the record of change.
**Status:** Taken by the build for Phase 2 slice B, pending product-owner review. Revisitable.
**Record:** `ADR_SLICE_B_INVENTORY.md` (ADR-P2-006).

## ADR-0019 — Documented, observed and simulated are schema values
**Decision:** every inventory row carries `provenance`; a tenant request may only write `documented`, and no reachability column exists, so nothing is online because it has an address.
**Status:** Taken by the build for Phase 2 slice B, pending product-owner review.
**Record:** `ADR_SLICE_B_INVENTORY.md` (ADR-P2-007).

## ADR-0020 — Asset, interface and address permissions
**Decision:** the ADR-P0-011 matrix, unchanged, for assets, interfaces and addresses; manufacturers and device models follow the asset rows.
**Status:** Taken by the build for Phase 2 slice B, pending product-owner review.
**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-013.

## ADR-0021 — Document storage
**Decision:** uploads go through the API with server-side size, type and content validation; the object path is derived from tenant and document id; downloads are sixty-second signed URLs after a permission check; the service-role key lives only in the storage adapter.
**Status:** Taken by the build for Phase 2 slice C, pending product-owner review. Revisitable.
**Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_C_DOCUMENTS_TOPOLOGY.md` (ADR-P2-009).

## ADR-0022 — Document links
**Decision:** one row per attachment, exactly one of asset or site, both enforced by check constraint and composite foreign keys.
**Status:** Taken by the build for Phase 2 slice C, pending product-owner review.
**Record:** `ADR_SLICE_C_DOCUMENTS_TOPOLOGY.md` (ADR-P2-010).

## ADR-0023 — Diagram topology
**Decision:** diagrams belong to a site, nodes may reference an asset of that site, edges connect nodes of one diagram, and provenance is constrained to `documented`.
**Status:** Taken by the build for Phase 2 slice C, pending product-owner review.
**Record:** `ADR_SLICE_C_DOCUMENTS_TOPOLOGY.md` (ADR-P2-011).

## ADR-0024 — Document and diagram permissions
**Decision:** the ADR-P0-011 matrix, unchanged.
**Status:** Taken by the build for Phase 2 slice C, pending product-owner review.
**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-014.

## ADR-0025 — Connection endpoints (D-08, taken 2026-12-23)
**Decision:** a connection has endpoint rows, each naming one interface or one asset at a unique position; a connection is created with its two ends in one transaction and can gain more later.
**Status:** Taken by the build for Phase 2 slice D, pending product-owner review. Revisitable.
**Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_D_NETWORK.md` (ADR-P2-013).

## ADR-0026 — Networks, segments and VLANs
**Decision:** a network is site-scoped or tenant-wide; a segment is a Postgres `cidr` with a gateway constrained inside it; a VLAN belongs to a site with a number unique per site and may be referenced by a segment of a matching site.
**Status:** Taken by the build for Phase 2 slice D, pending product-owner review.
**Record:** `ADR_SLICE_D_NETWORK.md` (ADR-P2-014).

## ADR-0027 — Documented and observed connectivity
**Decision:** every slice D table carries provenance; a tenant request may only write `documented`, and nothing in the slice configures a device.
**Status:** Taken by the build for Phase 2 slice D, pending product-owner review.
**Record:** `ADR_SLICE_D_NETWORK.md` (ADR-P2-015).

## ADR-0028 — Network, VLAN and connection permissions
**Decision:** the ADR-P0-011 matrix, unchanged.
**Status:** Taken by the build for Phase 2 slice D, pending product-owner review.
**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-015.

## ADR-0029 — Invitations and acceptance
**Decision:** an invitation is a row keyed by tenant and email; acceptance is a SECURITY DEFINER function that acts only on the caller's verified email claim.
**Status:** Taken by the build for Phase 2 slice E, pending product-owner review. Revisitable.
**Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_E_MEMBERSHIP_ARCHIVE.md` (ADR-P2-017).

## ADR-0030 — Membership administration rules
**Decision:** owners and admins administer membership; nobody changes their own role or status; only an owner grants or revokes the owner role; the last active owner cannot be demoted or suspended.
**Status:** Taken by the build for Phase 2 slice E, pending product-owner review.
**Record:** `ADR_SLICE_E_MEMBERSHIP_ARCHIVE.md` (ADR-P2-018).

## ADR-0031 — Archive and restore (D-09)
**Decision:** `archived_at` on customers, projects, sites, assets, networks and connections; lists exclude archived rows unless asked; archive and restore are audited; nothing is deleted.
**Status:** Taken by the build for Phase 2 slice E, pending product-owner review.
**Record:** `ADR_SLICE_E_MEMBERSHIP_ARCHIVE.md` (ADR-P2-019).

## ADR-0032 — Upload limits are configuration
**Decision:** `DOCUMENT_MAX_BYTES` and `DOCUMENT_ALLOWED_MIME_TYPES` override the defaults, a policy endpoint reports them, and a bucket refusal is reported as a limit error rather than a server fault.
**Status:** Taken by the build for Phase 2 slice E, pending product-owner review.
**Record:** `ADR_SLICE_E_MEMBERSHIP_ARCHIVE.md` (ADR-P2-020).

## ADR-0033 — Membership permissions
**Decision:** membership administration is owner and admin only, read included.
**Status:** Taken by the build for Phase 2 slice E, pending product-owner review.
**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-016.
## ADR-0034 — Self-service company creation (amends D-15a for Pilot)
**Decision:** a signed-in account with no company may create one, and becomes its owner. The only path is `create_tenant_for_self()`: a SECURITY DEFINER function granted to `authenticated` that refuses anyone who already belongs to a company or has already created one, and writes the tenant, the owner membership and the audit event in one transaction. There is still no INSERT policy or INSERT grant on `tenants`, so a tenant-scoped request cannot create a row it does not own, and nothing can delete one.
**Why:** the product owner asked on 2026-12-30 for a person who signs in (Google or email and password) with no company to be able to start one themselves. D-15a made provisioning Platform Operator only and allowed no customer self-service; that is what this amends, and only in this respect. Invitations from an owner or admin remain the way into an existing company.
**Status:** Taken by the build at the product owner's instruction, pending product-owner review of the wording. Revisitable (billing, quotas and tenant limits are still deferred, D-15b).
**Record:** `infrastructure/supabase/migrations/20261230230000_tenant_self_creation.sql`, `apps/api/src/modules/tenancy/`, `apps/web/app/(product)/welcome/page.tsx`.

## ADR-0035 — The second factor is a per-account switch, off by default (supersedes the aal2 rule for roles)
**Decision:** the second factor belongs to the person, not the role. Every account has a setting on its own row (`users.second_factor_enabled`), **off by default for everyone, including accounts that already enrolled a factor**. Off means no challenge at sign-in and nothing in sign-up or company creation that mentions two-factor. Turning it on makes the next sign-in ask for the code; if the person has no factor yet, the flow that turns it on enrols one first and comes back with the switch on. Turning it off keeps the factor: turning it on again needs no new QR code.
**What did not change:** stored factors, the enrolment and challenge endpoints, the BFF routes and the aal2 handling stay exactly as they are. The API's gate reads the caller's own setting instead of their role, and still answers `MFA_REQUIRED` when a session with the switch on has not presented a factor, so the screens that already understand that code keep working.
**Why:** the product owner, 2026-12-31: two-factor "takes time and the system should be easy", and then "make it a switch" (`اعملها مفتاح`). This supersedes ADR-P0-002 / D-02's requirement that Tenant Owner and Tenant Admin always present a second factor.
**Risk accepted:** an owner account is protected by its password alone unless that person turns the switch on. Revisit before the product holds more than a pilot's data.
**Status:** Taken by the build at the product owner's instruction. Reversible per account from the product itself.
**Record:** migration `20261231020000_account_second_factor.sql`, `apps/api/src/auth/mfa.policy.ts`, `apps/api/src/auth/request-context.factory.ts`, `apps/api/src/auth/presentation/me.controller.ts`, `apps/web/app/(product)/members/page.tsx`, `apps/web/app/mfa/page.tsx`.

## ADR-0036 — A customer's mobile and location, without a Google key
**Decision:** `customers` gains `mobile`, `location_text`, `latitude` and `longitude` (additive, all nullable). The location is stored twice: the text the person typed or pasted exactly as given, and the coordinates read out of it when a Google Maps link carries them. The screen offers one button that opens Google Maps with those coordinates (or with the address as a search). No Maps API key, no embedded map, no billing.
**Why:** the product owner asked on 2026-12-31 for the customer record to hold the client's mobile and a Google location, and his account has no card and no paid Google API key, so nothing here may need one.
**What it does not do:** resolve `maps.app.goo.gl` short links, which would mean the API calling Google on somebody else's request; a short link is kept as text and opens as itself. No geocoding of addresses either: an address becomes a Maps search, and Google resolves it in the browser.
**Status:** Taken by the build at the product owner's instruction.
**Record:** migration `20261231040000_customer_contact_location.sql`, `apps/api/src/modules/customers/application/geo.ts`, `apps/web/lib/maps.ts`.

## ADR-0037 — The asset lists show the address and the connector's state, not the generated tag
**Decision:** every list that led with the generated asset tag (assets, a site's assets, a customer's site assets) drops that column. In its place the list shows the device's IP address and what the connector last observed of it: `online` when the device appeared in the newest finished discovery run for its site, `offline` with when it was last seen when it was reported before but missed since, and "Never seen by the connector" when no run has ever reported it. The tag is untouched: still on the asset row, still on the asset's own page, still immutable. Sorting is by name (the new default) or creation time; search covers the tag, the name and the address.
**Why:** the product owner asked on 2026-12-31 for the generated tag to come out of the lists and the device's real address and real state to take its place, because the tag is a number the system invented and the address and the state are what an operator acts on.
**What it does not do:** it does not store a presence column, so the state is never stale in the database: it is derived from the connector's own rows every time the list is read. It does not invent an address for a documented device nobody has scanned: that row shows a dash, and its state says the connector has never seen it.
**Judgement calls worth a second look:** the address falls back to the address the connector reported (`discovery_candidates.last_address`) when the device has no interface address, because a connector-accepted device has no interfaces; and the address is read from the primary address on the asset's interfaces first, so a documented device keeps the address somebody typed.
**Status:** Taken by the build at the product owner's instruction.
**Record:** migration `20261231060000_asset_scan_state.sql`, `apps/api/src/modules/inventory/infrastructure/asset.repository.ts`, `apps/api/src/modules/inventory/infrastructure/asset-presence.ts`, `apps/web/lib/asset-presence.ts`, `tests/db/asset-scan.test.mjs`.
## ADR-0038 — A control channel to the connector: signed orders, remote update, reports
**Decision:** the server can ask one connector to do four things — scan now, upload a diagnostic bundle, restart the service, update to a published build — through a queue (`connector_commands`) the agent polls every pass (about 30 seconds). Every order is signed with a per-connector HMAC key issued once over the TLS channel the site token already authenticated (`connector_command_keys`), and the signature covers the exact bytes the agent receives: id, kind, expiry and the payload text. An agent that cannot verify an order refuses it and reports the refusal. Only a tenant owner or admin may queue one; publishing a build (`connector_releases`, version + https link + SHA-256) is the same bar.
**Why:** the product owner asked on 2026-12-31 for a way to drive the connector he runs on his own machine — push an update, ask for a scan, pull the reports we need — without downloading and reinstalling by hand each time. The connector was already reporting; nothing could answer it.
**Security boundary, stated plainly:** the site token is stored only as a hash, so the server cannot sign with it. A second key is therefore issued per connector and stored sealed with the API credential keyring when one is configured (`sealed`), so a read-only copy of the database cannot mint orders; without a keyring it is stored as key material and the row says so. An update order carries the installer URL *and* its checksum inside the signature, the agent verifies the checksum before running anything, and the installer runs as LocalSystem — which is exactly why a forged order had to be impossible rather than merely unlikely.
**What it does not do:** it is not a general remote shell. There are four kinds, each with a fixed payload shape, and an unknown kind is refused. There is no arbitrary command, no file fetch other than a checksummed installer, and no way for a connector to act on another connector's order.
**Status:** Taken by the build at the product owner's instruction.
**Record:** migration `20261231070000_connector_control_channel.sql`, `apps/api/src/modules/connector/application/connector-control.service.ts`, `connector/src/TechMap.Connector.Core/Api/CommandSignature.cs`, `connector/src/TechMap.Connector.Service/CommandRunner.cs`, `apps/web/app/(product)/sites/[siteId]/connector/page.tsx`.

## ADR-0038 — A day-one catalogue, and a model somebody can type
**Decision:** every company starts with a seeded catalogue in its own tables: Hikvision, Tiandy, Dahua and Uniview cameras and recorders, TP-Link routers and access points, and HP, Canon, Epson, Brother and Xerox printers, as ordinary rows the company can rename or delete. The seed runs for every company that already exists (in the same migration) and for every company created afterwards, through an `after insert` trigger on `tenants` that calls the same function, so a future provisioning path cannot forget it. Matching is on the lowercased name, so nothing duplicates and a company's own row wins. The model picker adds a missing model inline, the way the manufacturer picker already does. And `assets.model_text` keeps a model somebody typed when the list has none: an asset carries a model row or the typed text, never both, and the typed text is never matched to a list row behind the person's back.
**Why:** the product owner asked on 2026-12-31 for the model list not to be empty on day one, for the models Compu Mob actually installs, for existing companies to get them too, and for a typed model when the exact one is missing. The seeded list is a starting point, not a catalogue the product depends on: nothing validates against it and no asset points at it by name.
**What it does not do:** it does not touch a company's own rows, does not delete seeded rows on rollback (they are the company's data once created), and does not add a model-matching or autocomplete feature beyond the picker's search.
**Judgement calls worth a second look:** the seeded list is a fixed starting set in SQL, so extending it later means a new migration that calls `seed_tenant_catalog()` for every company; and a typed model is deliberately not offered for matching against the list.
**Status:** Taken by the build at the product owner's instruction.
**Record:** migration `20261231080000_seeded_device_models.sql`, `apps/api/src/modules/inventory/`, `apps/web/app/(product)/assets/page.tsx`, `tests/db/seeded-models.test.mjs`.

## ADR-0039 — The asset tag is the company's own sequence: CM-001 onwards
**Decision:** a new asset's tag comes from a counter per company, allocated in the database by `next_asset_tag()` and filled by a before-insert trigger when the caller supplies none: CM-001, CM-002, CM-003, and CM-1000 after CM-999. A number is never reissued, including after an asset is archived. Every asset that existed before this change was renumbered in the same migration, per company, in creation order, starting at CM-001; the immutability guard was lifted inside that one transaction and restored before it ended. The two constraints on the column moved with it: the tag is unique per company rather than globally (every company starts at CM-001), and the format check accepts both `CM-[0-9]{3,}` and the old `TM-[0-9]{6,}` so nothing that reads a tag has to care which form it is. The global `asset_tag_seq` sequence is left in place, unused.
**Why:** the product owner asked on 2026-12-31 for a fixed per-company sequence starting at CM-001 instead of the global TM-000001 style, and then for the existing assets to be renumbered too, accepting the cost of the old tags disappearing.
**What it does not do:** it does not touch any reference to an asset. Ids, interfaces, addresses, documents, diagrams, alerts, work orders and audit rows all point at the asset by id, so a renumbered asset keeps everything attached to it. Two places keep a tag as text deliberately and are left alone: audit metadata and alert detail record what the tag was when the event happened, and `discovery_candidates.asset_tag` is what a scan said about the device itself.
**Risk accepted:** a device that carries its old TM- tag physically (a printed label) no longer matches its record by tag; the review screen's tag suggestion is the only place that compares tags as text, and serial number and MAC address still match. A tag printed before this change is now wrong on the label.
**Status:** Taken by the build at the product owner's instruction. Reversible only by renumbering again, which the rollback deliberately refuses to do.
**Record:** migration `20261231100000_asset_tag_cm_sequence.sql`, `tests/db/asset-tag-sequence.test.mjs`.

## OPEN DECISIONS
- Multi-tenant membership: single-tenant user vs multi-tenant user in first release.
- Exact role-permission matrix and custom roles.
- Authentication provider, MFA, session duration, and account recovery.
- ~~Asset tag sequence scope and format beyond `TM-` prefix.~~ Resolved by ADR-0016 (pending product-owner review).
- ~~Exact site/location hierarchy and supported location types.~~ Resolved for the pilot shape by ADR-0014 (pending product-owner review).
- ~~Network/IP/VLAN schema details and IPv6 normalization rules.~~ Address storage resolved by ADR-0017; networks, segments and VLANs by ADR-0026.
- Diagram editor library and supported file formats/size limits.
- Work-order states, assignment, and closeout rules.
- Offline dataset preparation and retention policy on shared devices.
- Report templates and export formats.
- Hosting region, backup RPO/RTO, and production SLOs.
- Pricing, subscription/billing, quotas, and tenant lifecycle policy.
