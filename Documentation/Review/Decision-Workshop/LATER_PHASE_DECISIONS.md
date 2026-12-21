# Later Phase Decisions (Groups B and D)

**Status:** Proposals only. All approval fields are **OPEN / UNAPPROVED**.
**Date:** 21 December 2026

Covers Group B (Early Product Decisions, needed before specific phases) and Group D (Deferrable / Future Scope). Group A is in `FOUNDATION_DECISIONS.md`. Group C is in `ENGINEERING_RECOMMENDATIONS.md`.

---

## Group B — Early Product Decisions

### D-04 — Asset tag numbering/scope/concurrency/deleted-tag reuse

**Primary group:** B (Phase 3). **Depends on:** D-01.

1. **What needs to be decided:** Exact `TM-` tag format, uniqueness scope (tenant-wide recommended), sequence allocation strategy, and deleted/archived tag reuse policy.
2. **Why it matters:** PRD-AST-002/003 require stable unique ID and `TM-` prefix but leave rules OPEN. Affects DB uniqueness, concurrency, imports, and UX.
3. **Recommended option:** `TM-` + zero-padded numeric sequence, **unique per tenant**, allocated by server-side transactional sequence/allocator; **never reuse** a tag once assigned (even if archived/deleted). Display immutable; allow internal UUID as canonical key.
4. **Alternatives & trade-offs:** Global uniqueness (simpler but leaks cross-tenant volume signal, rejected); reuse deleted tags (confusing audit/history); random suffix (no ordering). Tenant-wide sequence + no reuse is safest for audit.
5. **Implications:** Security: no tenant info leak in tag. Data model: unique constraint (tenant_id, asset_tag); allocator table/sequence. UX: show tag read-only after creation. Offline: server assigns final tag or client reserves via server; offline-created assets need provisional local ID reconciled to server tag.
6. **What can safely be deferred:** Custom tag prefixes per tenant; import mapping rules (but reserve format).
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-05 — Site/location hierarchy & supported location types

**Primary group:** B (Phase 2). **Depends on:** D-01.

1. **What needs to be decided:** Supported location types/levels, maximum depth (if any), and whether hierarchy is fixed or configurable.
2. **Why it matters:** PRD-LOC-001/002 require structured hierarchy and cycle/invalid-parent prevention; ADR lists exact hierarchy OPEN.
3. **Recommended option:** Fixed MVP type set: `building`, `floor`, `room`, `rack`, `area` (extensible enum later); allow arbitrary depth but enforce valid parent-child rules and same-site constraint; root locations belong to site.
4. **Alternatives & trade-offs:** Fully free-form types (flexible but inconsistent reporting); strict fixed depth (simple but too rigid for real sites); configurable per tenant (over-engineered for Pilot).
5. **Implications:** Security: tenant/site ownership checked. Data model: `location_type` enum; `parent_location_id` nullable; same-site/tenant FK checks. UX: tree view + breadcrumb. Offline: hierarchy edits need dependency ordering.
6. **What can safely be deferred:** Custom types per tenant; geo-coordinates.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-06 — Network/IP/VLAN schema details & IPv6 normalization rules

**Primary group:** B (Phase 3/4). **Depends on:** D-01.

1. **What needs to be decided:** Canonical fields for networks/segments/VLANs/IP assignments; IPv6 normalization (RFC 5952 lowercase compressed) and IPv4 canonical form; whether IPs can exist without interface.
2. **Why it matters:** PRD-AST-006, PRD-NET-001..003 require multi-IP, VLAN references, and no scalar IP-on-asset. F-11 flags schema ambiguity.
3. **Recommended option:** `ip_addresses` stores `address_family` (v4/v6), `canonical_address` (normalized text), optional `prefix_length`, FK to `asset_interface_id` (nullable only for documented non-interface endpoints if approved) and optional `network_segment_id`. VLAN: `vlan_id` integer + name + site/network scope. Normalize IPv6 to RFC 5952; IPv4 dotted-decimal canonical.
4. **Alternatives & trade-offs:** Store raw strings only (breaks uniqueness/search); use DB inet type (good but needs careful ORM/validation); allow IP without interface (flexible but ambiguous).
5. **Implications:** Security: validate input server-side. Data model: uniqueness per tenant+canonical_address+scope to be defined. UX: clear interface assignment. Offline: validation must match server.
6. **What can safely be deferred:** IPAM automation, DHCP integration, subnet calculator.
7. **PO approval required?** **Yes** for normalization/uniqueness scope. Approval: [ ] OPEN.

---

### D-07 — IP assignment temporal history in MVP

**Primary group:** B (Phase 3/4). **Depends on:** D-06.

1. **What needs to be decided:** Whether IP assignments are current-state only or historically versioned in MVP.
2. **Why it matters:** 04-DATA_MODEL.md notes "Interface 1—N IP assignments over time where history is required" (OPEN). Affects schema and audit.
3. **Recommended option:** **Current-state for MVP** (one active assignment record per interface/address scope) plus audit events for changes; design schema so history table can be added later.
4. **Alternatives & trade-offs:** Full temporal history now (better forensics, more complexity/conflict rules); current-state only (simpler).
5. **Implications:** Data model: `assigned_at`/`removed_at` nullable fields possible but defer. UX: show current assignment + audit trail. Offline: simpler conflict handling.
6. **What can safely be deferred:** Full temporal history (post-Pilot).
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-08 — Connection endpoint model

**Primary group:** B (Phase 4). **Depends on:** D-06.

1. **What needs to be decided:** What entities can be connection endpoints (asset, interface/port, patch panel port, wall outlet, wireless link endpoint), cardinality, and directionality.
2. **Why it matters:** PRD-NET-004/005 and 04-DATA_MODEL.md require validated endpoints; F-12/F-25 flag ambiguity.
3. **Recommended option:** MVP endpoint types: `asset_interface` (preferred) and `asset` (only when interface unknown, marked degraded). Support exactly 2 endpoints per connection; `connection_type` = `physical` or `logical`. Defer patch-panel/wall-outlet as first-class entities to post-MVP unless PO requires.
4. **Alternatives & trade-offs:** Full endpoint polymorphism now (flexible, complex); interface-only (clean but blocks incomplete field data). Asset+interface compromise fits field reality.
5. **Implications:** Security: both endpoints must be in same tenant and authorized. Data model: `connection_endpoints` table or two FK columns with type discriminator; enforce no self-connection. UX: show unknown endpoint clearly. Offline: validate references.
6. **What can safely be deferred:** Patch panel/wall outlet/cable objects; multi-endpoint connections; wireless signal metadata.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-09 — Soft-delete/archive policy by entity

**Primary group:** B (Phases 2–5). **Depends on:** D-01.

1. **What needs to be decided:** Per-entity lifecycle: hard delete, soft delete, archive/cancel; who can restore; retention.
2. **Why it matters:** PRD-OPS-004 requires history-preserving archive/cancel for important records; 04-DATA_MODEL.md §4 lists this OPEN. F-32.
3. **Recommended option:** No hard delete for audit-relevant records. Default: `active/archived` for customers/projects/sites/locations/assets/networks/VLANs/drawings; `active/cancelled/closed` as applicable for work orders; `audit_events` append-only always. Hard delete only for draft local-only objects never synced (if any). Restore allowed for archived by Admin/Owner.
4. **Alternatives & trade-offs:** Hard delete everywhere (simple, breaks audit/history); soft delete everywhere (hidden complexity). Entity-specific policy is best.
5. **Implications:** Security: delete/restore permissions explicit. Data model: `status`/`archived_at`/`archived_by`; FK behavior restrict/set-null rules per entity. UX: archive confirmation with impact. Offline: archive conflicts must not silently override newer edits.
6. **What can safely be deferred:** Legal hold, retention automation, permanent purge workflow.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-10 — Diagram editor library & supported file formats/size limits

**Primary group:** B (Phase 5). **Depends on:** D-01.

1. **What needs to be decided:** Diagram editor technology/library, supported drawing file formats, max file size/page count, and storage limits.
2. **Why it matters:** PRD-DWG-001 requires upload "within configured limits and allowed formats" (undefined). Affects security, UX, storage cost.
3. **Recommended option:** **Engineering selects library** (C) subject to constraints: supports canvas/SVG, object linking to canonical IDs, export, accessible controls. **PO approves formats/limits:** allow PDF/PNG/JPG/SVG for drawing uploads; max 25 MB per file (Pilot), max pages TBD; private storage only.
4. **Alternatives & trade-offs:** CAD-native formats (DWG/DXF) — complex parsing/risk; allow any format — security risk. Restrictive list is safer for Pilot.
5. **Implications:** Security: MIME/type validation, malware scanning strategy, no public buckets. Data model: file metadata, checksum, size, mime. UX: upload progress/errors. Offline: uploads require connectivity unless explicitly deferred.
6. **What can safely be deferred:** DWG/DXF conversion; real-time collaborative editing.
7. **PO approval required?** **Yes** for formats/limits; engineering choice for library. Approval: [ ] OPEN.

---

### D-11 — Work-order states, assignment model, closeout rules

**Primary group:** B (Phase 5). **Depends on:** D-03.

1. **What needs to be decided:** Work-order state machine, assignment targets, required closeout fields, and SLA/priority in MVP.
2. **Why it matters:** PRD-OPS-002 says "within approved MVP scope" (undefined). F-18.
3. **Recommended option:** Minimal states: `draft -> open -> in_progress -> blocked -> completed -> cancelled` (allow reopen from completed by Manager/Admin). Assignment to one primary user (Technician/Engineer) optional; link to site and optional assets. Closeout requires outcome note and completion timestamp. No SLA in MVP.
4. **Alternatives & trade-offs:** Complex ITSM workflow (too big); no states (no operational value).
5. **Implications:** Security: only authorized roles assign/close. Data model: `work_orders`, `work_order_events` append-only history. UX: status timeline. Offline: status updates are conflict-prone — require explicit conflict handling.
6. **What can safely be deferred:** SLA timers, multi-assignee, parts/inventory, customer approval.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-12 — Offline dataset preparation & retention policy on shared devices

**Primary group:** B (Phase 6). **Depends on:** D-01, D-02.

1. **What needs to be decided:** How data is selected for offline use, how long retained, and what happens on logout/account switch/shared device.
2. **Why it matters:** 07-OFFLINE_SYNC.md §2/§8 requires approved dataset and protection on shared devices; ADR OPEN. F-14.
3. **Recommended option:** User explicitly marks sites/projects for offline sync ("Make available offline"); retain until user removes or logout on shared-device mode; on logout clear cached tenant data and outbox only after sync confirmation or explicit "keep unsynced work" warning with encrypted/local isolation. Default: shared-device safe mode.
4. **Alternatives & trade-offs:** Auto-cache everything (storage/security risk); never retain after logout (data loss risk). Explicit opt-in is safest.
5. **Implications:** Security: no secrets cached; encrypt/protect local DB where feasible; clear on account switch. Data model: local sync manifest. UX: clear "available offline" and storage indicators. Offline: quota/eviction handling.
6. **What can safely be deferred:** Background delta sync, per-entity selective sync rules beyond site/project.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-13 — Report templates and export formats

**Primary group:** B (Phase 5/7). **Depends on:** D-03.

1. **What needs to be decided:** Which report templates exist in MVP and export formats (CSV/PDF/JSON etc.).
2. **Why it matters:** PRD-RPT-001/002 says basic reports in MVP but "Exact report templates and formats are OPEN" (F-13 contradiction).
3. **Recommended option:** MVP templates: Asset inventory by site, Network connections by site, Work-order status summary, Audit/activity export (admin only). Formats: CSV and PDF for tabular reports; JSON optional for admin export. All tenant-scoped and permission-checked.
4. **Alternatives & trade-offs:** Many templates (scope creep); PDF only (hard to analyze). Small fixed set is enough for Pilot.
5. **Implications:** Security: export authorization, no cross-tenant leakage, redact sensitive fields. Data model: report queries read-only. UX: filter + preview + export. Offline: exports online-only.
6. **What can safely be deferred:** Custom report builder, scheduled reports, BI integrations.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-16 — Comments / activity_events beyond audit events

**Primary group:** B (Phase 2–5, can default early). **Depends on:** D-01.

1. **What needs to be decided:** Whether MVP includes user comments and/or a separate activity timeline entity beyond immutable audit events.
2. **Why it matters:** 04-DATA_MODEL.md §1 lists `comments` / `activity_events` as "only if needed beyond audit events; avoid duplicating audit semantics" (F-19).
3. **Recommended option:** **MVP: no separate comments entity; use audit/activity read model derived from `audit_events` plus work-order events.** Add comments only if PO requires human collaboration notes.
4. **Alternatives & trade-offs:** Comments now (useful collaboration, moderation/scope needed); audit-only (simpler, less noisy).
5. **Implications:** Security: comments would need tenant scoping and moderation rules. Data model: avoid duplicate sources of truth. UX: activity timeline still required.
6. **What can safely be deferred:** Comments, mentions, attachments on comments.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-17 — Schema for extensible technical attributes on assets

**Primary group:** B (Phase 3). **Depends on:** D-04.

1. **What needs to be decided:** How extensible asset attributes are modeled (typed EAV, JSONB, template per asset type).
2. **Why it matters:** PRD-AST-005 requires "extensible technical attributes" (F-16).
3. **Recommended option:** MVP: **JSONB `attributes` object with server-side schema validation per asset category** (small controlled key set). Do not build a full EAV admin builder in Pilot.
4. **Alternatives & trade-offs:** EAV (queryable but complex); free JSON (flexible but garbage data); typed columns only (rigid). Validated JSONB is balanced.
5. **Implications:** Security: validate keys/values/types server-side; prevent oversized payloads. Data model: JSONB + GIN index only where needed. UX: category-driven fields. Offline: same validation.
6. **What can safely be deferred:** Custom attribute builder UI, cross-tenant templates marketplace.
7. **PO approval required?** **Yes** for the initial attribute sets per category. Approval: [ ] OPEN.

---

### D-18 — Which workflows are offline-approved

**Primary group:** B (Phase 6). **Depends on:** D-01, D-12.

1. **What needs to be decided:** Exact MVP workflows/entities that can be created/edited offline.
2. **Why it matters:** PRD-OFF-002 says "Approved workflows can be performed offline" but none are enumerated (F-14).
3. **Recommended option:** Pilot offline-approved set: view cached site/asset/network data; create/update assets, locations, maintenance notes, work-order status updates, and field attachments metadata (upload queued) for pre-synced sites. Exclude: tenant/membership admin, permission changes, report exports, bulk deletes/archives, diagram structural edits (unless later approved).
4. **Alternatives & trade-offs:** Broad offline support (high conflict surface); minimal (less field value).
5. **Implications:** Security: local cache scoped to tenant+user. Data model: outbox entity allowlist. UX: "offline-available" labeling. Offline: conflict tests per entity.
6. **What can safely be deferred:** Offline diagram editing, offline admin workflows.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-19 — "Where required" obligation for site/location hierarchy

**Primary group:** B (Phase 2). **Depends on:** D-05.

1. **What needs to be decided:** Is a location hierarchy mandatory for all sites in MVP, or optional?
2. **Why it matters:** PRD-LOC-001 contains "where required" (F-09/F-19 ambiguity).
3. **Recommended option:** **Hierarchy supported everywhere; minimum one default site-level location not mandatory.** Assets may be linked to site directly and optionally to a location. Require location when a workflow depends on it (none in MVP).
4. **Alternatives & trade-offs:** Mandatory hierarchy (clean but burdensome for small sites); fully optional (flexible). Optional-with-support is pragmatic.
5. **Implications:** Data model: `asset.location_id` nullable. UX: allow "site only" selection. Reports: group by site when no location.
6. **What can safely be deferred:** Mandatory location for certain asset categories.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

### D-20 — Project–site relationship rules and constraint design

**Primary group:** B (Phase 2). **Depends on:** D-05.

1. **What needs to be decided:** Cardinality and business rules for project-site association; can a site belong to multiple projects? must both belong to same customer? can project exist without site?
2. **Why it matters:** PRD-ORG-002..004 and 04-DATA_MODEL.md §2 describe the rule but not the enforceable constraint details (F-10).
3. **Recommended option:** A project belongs to one customer. A project may associate with zero-to-many sites; a site may associate with zero-to-many projects; **both must belong to same customer and same tenant**. Enforce with DB constraints/triggers (engineering design in C).
4. **Alternatives & trade-offs:** One project per site (too rigid); no same-customer constraint (data integrity risk).
5. **Implications:** Security/data integrity: prevents cross-customer linkage. Data model: `project_sites` junction with composite FK enforcement. UX: site picker filtered by customer.
6. **What can safely be deferred:** Primary site flag, project phases.
7. **PO approval required?** **Yes** for business rule; engineering owns constraint mechanism. Approval: [ ] OPEN.

---

### D-28 — First-tenant setup flow

**Primary group:** B (Phase 1/2 boundary). **Depends on:** D-15a, D-01, D-03.

1. **What needs to be decided:** The exact Pilot onboarding flow: who creates tenant, who creates first admin, and the minimum setup steps.
2. **Why it matters:** 08-UX Journey A requires create tenant → configure profile → invite members → ... F-23 GAP.
3. **Recommended option:** **Platform Operator (Compu Mob, platform-level role; not Tenant Owner/Admin)** provisions tenant + assigns initial Tenant Owner (D-15a). **Tenant Owner/Admin** then completes in-tenant setup: profile completion, invite members, create customer/project/site. No self-serve tenant creation in Pilot.
4. **Alternatives & trade-offs:** Self-serve (deferred). Operator-only full setup (slow but safe).
5. **Implications:** UX: onboarding checklist. Security: invitation acceptance validates email/token; platform vs tenant boundary preserved (D-15a/D-03). Offline: not offline.
6. **What can safely be deferred:** Self-serve signup, in-app billing setup, SSO setup wizard.
7. **PO approval required?** **Yes.** Approval: [ ] OPEN.

---

## Group D — Deferrable / Future Scope

### D-14 — Hosting region, backup RPO/RTO, production SLOs

**Primary group:** D (Deferrable for foundation start; **must be decided before Phase 7/production**).

1. **What needs to be decided:** Hosting region/data residency, backup frequency, backup retention, RPO/RTO, restore-test cadence, and production SLOs.
2. **Why it matters:** 11-OPERATIONS_RELEASE.md §4 and NFR-PERF-001 require defined targets; ADR lists OPEN. Not needed to start Phase 1 in isolated dev/test, but required before production.
3. **Recommended option:** Keep hosting region, backup frequency, backup retention, RPO/RTO, restore-test cadence, and production SLO values **explicitly UNDECIDED** until the appropriate production gate. For Phase 1–6, use isolated dev/test/staging environments with backups/restore capability appropriate to the selected platform; no numeric backup/SLO target is approved by this document. Do not invent SLO numbers.
4. **Alternatives & trade-offs:** Decide now (good if region known) vs defer (avoids fake targets). Deferral is safe only until Phase 7.
5. **Implications:** Security/compliance: region affects data residency. Ops: backup/restore runbook required before production. Performance: NFR-PERF-001 remains OPEN.
6. **What can safely be deferred:** Final numeric/region values until pre-production; but **not** past Phase 7 gate.
7. **PO approval required?** **Yes** before production. Approval: [ ] OPEN.

---

### D-15b — Billing/subscription/quotas (sub-scope of D-15)

**Primary group:** D (commercial deferral). See D-15 in `FOUNDATION_DECISIONS.md`.

1. **What needs to be decided:** Pricing, subscription plans, billing provider, quotas/limits, overage policy.
2. **Why it matters:** Commercial launch concern; not required for Pilot foundation.
3. **Recommended option:** Defer entirely. Use operator-controlled Pilot with no billing.
4. **Alternatives & trade-offs:** Early billing adds scope and compliance risk.
5. **Implications:** No billing data model in MVP; design tenant model to allow later subscription linkage.
6. **What can safely be deferred:** All of it until commercial phase.
7. **PO approval required?** **Yes** when taken up. Approval: [ ] DEFERRED.

---

## Deferral safety notes

Deferring D-14/D-15b is safe for Phase 1 only if: isolated environments are used; no production customer data is onboarded; no SLO/pricing commitments are made; tenant model remains extensible. Deferring B decisions is safe only until their listed phase gates.
