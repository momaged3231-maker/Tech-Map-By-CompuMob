# Engineering Recommendations (Group C)

**Status:** Engineering proposals/specifications. Updated 2026-12-21 with PO decision consolidation.
**Date:** 2026-12-21 (consolidation)
**PO status notes:** D-22 ACKNOWLEDGED (no public API promise in MVP; internal implementation engineering-owned). D-24 APPROVED (canonical IDs/mapping rule). D-26 principles APPROVED; D-26 engineering specification is PENDING PO REVIEW (see D26_SECURITY_AUDIT_ENGINEERING_SPEC.md) — not fully approved. D-21/D-23/D-25/D-27 remain OPEN/UNAPPROVED engineering recommendations unless noted.

These decisions are primarily engineering-owned (schema/contract/test/implementation design). They must still respect approved product requirements and must not weaken security, auditability, offline isolation, or data integrity.

---

## D-21 — Search contract (endpoint, parameters, result contract)

**Primary group:** C. **Depends on:** D-22.

1. **What needs to be decided:** Standard search/filter/pagination contract pattern for list endpoints.
2. **Why it matters:** F-26 notes search is mentioned only negatively; 06-API_CONTRACT.md §5 requires bounded pagination, stable sorting, allowlisted filters.
3. **Recommended option (engineering):** For each resource list endpoint, define explicit allowlisted query params: `q` (text, optional), resource-specific filters, `cursor` or `page` (one standard), `limit` (max capped, e.g. 50), `sort` (allowlisted fields only). Response includes `data[]` and `meta` (next cursor/total where safe). No raw SQL/order expressions.
4. **Alternatives & trade-offs:** Offset pagination (simple, slow on large sets) vs cursor (stable). Offset acceptable for Pilot sizes; cursor preferred for assets/events.
5. **Implications:** Security: allowlist only; no injection; tenant scope always applied. Data model: indexes on search fields. UX: consistent list controls. Offline: local search on cached subset only.
6. **What can safely be deferred:** Full-text search engine, cross-entity global search.
7. **PO approval required?** **No**, unless PO wants specific search UX. Engineering owns within contract rules.

---

## D-22 — API contract boundary and conventions

**Primary group:** C (engineering-owned). **Depends on:** D-02 (auth context), stack confirmation (F-29).
**Status (2026-12-21): ACKNOWLEDGED** by Product Owner (no public API promise in MVP; internal transport/implementation engineering-owned; clear internal contracts and server-side validation required; future public API requires separate decision).

1. **What needs to be decided (engineering-owned):** Internal transport/boundary style, DTO schema source of truth, server-side validation mechanism, and compatibility conventions for internal modules. These are implementation details, not Product Owner product decisions.
2. **Why it matters:** 06-API_CONTRACT.md §2 allows REST or server actions/RPC but requires same contracts/authorization; §8 requires OpenAPI or equivalent once selected. F-20/F-29.
3. **Recommended option (engineering):** Use the approved stack's native server-side boundary. Define one internal contract layer with server-side validation and typed DTOs. Internal UI calls may use route handlers, server actions, or RPC as engineering prefers, provided they preserve resource contracts, idempotency, error shape, authorization, tenant isolation, and audit behavior. If/when an external integration surface is introduced (future, out of MVP), publish an explicit API contract/versioning policy at that time.
4. **Alternatives & trade-offs:** Pure REST only / pure server actions only / hybrid. **Technical transport preference is not a PO approval blocker** for MVP; it is an engineering decision constrained by security/contract rules.
5. **Implications:** Security: server-side validation on every boundary; no direct DB trust. Data model: DTOs map to domain, not 1:1 DB rows. UX: consistent error/loading. Offline: sync boundary must be stable and idempotent.
6. **What can safely be deferred:** Public API / third-party developer portal; external versioned API commitments.
7. **PO approval/acknowledgement required?** **PO acknowledgement only** of the product boundary: **no public API promise in MVP** and no external integration commitment. No PO approval is required for internal transport preference (REST vs server actions/RPC) as long as contract/security rules are met.

---

## D-23 — Per-requirement acceptance criteria template

**Primary group:** C (engineering-owned QA/governance). **Depends on:** D-24.

1. **What needs to be decided:** Template and minimum evidence for marking a requirement complete.
2. **Why it matters:** PRD §5 defines acceptance standard but not per-requirement criteria (F-03). 09-TEST_STRATEGY.md requires mapped evidence.
3. **Recommended option (engineering):** For each requirement ID record: requirement statement; scope/in-scope/out; happy path; validation/error path; permission-denied path; tenant-isolation negative case (where applicable); offline/conflict case (where applicable); audit/event evidence; test IDs; evidence artifact (screenshot/log/recording); status. Store as a table in traceability pack.
4. **Alternatives & trade-offs:** Minimal checklist (fast, weak) vs full template (slower, auditable). Full template for security/tenant/offline-critical requirements; lighter for low-risk UI.
5. **Implications:** Security/test: ensures negative tests exist. Ops: supports release gate evidence.
6. **What can safely be deferred:** Automated traceability tooling.
7. **PO approval required?** **PO acknowledgement** of template (governance). Engineering owns template structure and test evidence mechanics; PO retains approval of product acceptance meaning.

---

## D-24 — Canonical requirement ID scheme and traceability mapping

**Primary group:** C (governance). **Depends on:** none.
**Status (2026-12-21): APPROVED** by Product Owner. Mapping artifact: D24_REQUIREMENT_ID_MAPPING.md.

1. **What needs to be decided:** One canonical requirement ID scheme and mapping from existing IDs.
2. **Why it matters:** F-01 CONTRADICTION: PRD uses `PRD-AST-001` style; traceability uses bare IDs; labels mismatch (e.g., ORG-002/003).
3. **Recommended option (engineering/governance):** Adopt `PRD-<AREA>-<NNN>` as canonical (matches PRD). Keep a mapping table: `Canonical ID | Legacy traceability ID | Title | Source | Status`. Update traceability matrix in a **new review artifact** (not modifying source docs) after PO acknowledgement.
4. **Alternatives & trade-offs:** Rename everything in source docs (violates "do not modify original 16 source documents"); keep both unmapped (current broken state).
5. **Implications:** All future test IDs/evidence reference canonical ID. No code impact now.
6. **What can safely be deferred:** Automated linting.
7. **PO approval required?** **Yes (acknowledgement).** This resolves an existing contradiction only after explicit approval.

---

## D-25 — Canonical terminology glossary

**Primary group:** C (engineering-owned documentation hygiene). **Depends on:** D-24.

1. **What needs to be decided:** Canonical names for drifting terms (IP address vs IP assignment, connection endpoint vs endpoint, hierarchy terms, etc.).
2. **Why it matters:** F-30 ambiguity affects schema/entity naming and UI.
3. **Recommended option (engineering):** Publish a glossary addendum (new review file when approved) mapping canonical term -> forbidden/legacy synonyms. Proposed canonicals: "IP assignment" for the record, "IP address" for the value; "Connection endpoint" for the endpoint record; "Location" for hierarchy node; "Asset tag" for human-readable tag. Do not alter source glossary until approved.
4. **Alternatives & trade-offs:** Ad hoc naming (drift continues).
5. **Implications:** Data model and DTO naming consistency.
6. **What can safely be deferred:** None after schema work starts.
7. **PO approval required?** **PO acknowledgement** of the canonical-term addendum (governance hygiene). Engineering owns term selection within approved product meaning; no source-doc modification.

---

## D-26 — Audit scope for authentication/session events

**Primary group:** C but **security-sensitive; requires PO approval**. **Depends on:** D-02, D-03 (audit visibility roles).
**Status (2026-12-21): Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW.** Principles recorded in PRODUCT_OWNER_DECISION_REGISTER.md. Detailed spec in D26_SECURITY_AUDIT_ENGINEERING_SPEC.md. Not fully approved.

1. **What needs to be decided:** Which auth/session events are audit events, minimum data carried, how unauthenticated events are attributed, and how login-failure logging is aggregated/thresholded without logging credentials or tokens.
2. **Why it matters:** PRD-AUD-001 requires audit for security-sensitive mutations; 05-SECURITY_RBAC.md §6 defines fields. F-31 flags missing auth-event scope.
3. **Recommended option (engineering, security):** Audit these events: login success, login failure (aggregated/thresholded), logout, session revoked/expired (system), MFA enrolled/disabled/recovery used, password changed/reset requested/reset completed, account recovery completed, invitation created/accepted/revoked, membership role changed, tenant created/suspended/reactivated/deactivated, privileged role/admin actions. Never log secrets, passwords, tokens, OTP codes, recovery codes, or full session cookies.

   **Unauthenticated event attribution (clarification):**
   - For **login failure / reset request / recovery attempt** where no authenticated actor exists: `actor_user_id = null`, `actor_type = unauthenticated` (or equivalent), `tenant_id = null/unknown` unless tenant can be safely resolved from a validated non-secret context. Do not guess tenant from user input.
   - Use a **normalized subject identifier fingerprint** for correlation (e.g., one-way hash of normalized email/username with server-side salt) rather than storing raw credential input; raw identifier storage decision remains OPEN (privacy).
   - Capture request/correlation ID, timestamp, outcome, failure category (e.g., invalid_credentials, account_locked, MFA_failed) without secret values.

   **Login-failure aggregation/thresholding (no credentials/tokens):**
   - Record individual audit event for first failure in a window and for security-significant transitions (lockout, MFA lockout, suspicious threshold reached); aggregate repeated failures into windowed counters (e.g., per subject fingerprint / per IP / per tenant context when known) with `first_seen`, `last_seen`, `count`, `window`.
   - Thresholds/lockout values are **UNDECIDED** (no numbers invented); engineering may implement configurable limits after PO approval.
   - Never log password, OTP, token, cookie, authorization header, or raw recovery code.

   **Minimum fields (per 05-SECURITY_RBAC.md §6, privacy-filtered):** event_id, event_type, actor_user_id nullable, actor_type, tenant_id nullable, target_type/id nullable, timestamp (UTC), outcome, request/correlation_id, source_ip (privacy decision OPEN), user_agent (privacy decision OPEN), safe metadata JSON (no secrets).

4. **Alternatives & trade-offs:** Log everything (privacy/noise risk) vs minimal (forensics gap). Individual+windowed aggregation balances forensics and volume.
5. **Implications:** Security: audit integrity/append-only. Data model: audit event type enum; optional aggregation support. UX: admin/auditor audit view consistent with D-03 (Auditor full tenant audit scope; Tenant Owner/Admin as approved). Offline: local queue does not replace server audit.
6. **What can safely be deferred:** SIEM export, anomaly detection, automated alerting workflows.
7. **PO approval required?** **Yes** (security-sensitive).

**Privacy-sensitive / retention decisions that remain OPEN (PO approval required):**
- Store raw vs hashed subject identifier for unauthenticated attempts.
- Store source IP and user agent (and whether to mask/truncate).
- Audit log retention period and legal/compliance basis.
- Audit export scope and who can export (see D-03 unresolved permissions).
- Threshold/lockout numeric values and aggregation window sizes.
- Whether audit logs are accessible in-tenant to Tenant Owner/Admin or Auditor-only for specific event classes.

---

## D-27 — Conflict resolution rules

**Primary group:** C (product-visible behavior requires PO approval). **Depends on:** D-18.

1. **What needs to be decided:** Per-entity conflict rules for offline sync: when to merge, when to conflict, and resolution UX.
2. **Why it matters:** 07-OFFLINE_SYNC.md §5 states principles but no concrete rules (F-33). PRD-OFF-006 forbids silent overwrite.
3. **Recommended option (engineering):**
   - **Auto-merge (safe):** append-only records (maintenance notes, work-order events) if IDs unique; non-overlapping field updates only when server supports field-level versioning (defer).
   - **Conflict (manual):** same scalar field updated concurrently; status transitions incompatible; archive/delete vs update; relationship/ownership changes.
   - **Reject:** invalid reference, permission denied, schema validation failure.
   - **UX:** show local vs server vs base; user chooses keep local (reapply as new version), keep server, or manual edit; never silent last-write-wins.
4. **Alternatives & trade-offs:** Last-write-wins (unsafe); full CRDT (overkill). Manual conflict for important fields is correct for Pilot.
5. **Implications:** Security: conflict payloads must be tenant-scoped. Data model: baseVersion/version token required. UX: conflict queue. Offline: durable outbox preserves failed/conflicted ops.
6. **What can safely be deferred:** Field-level auto-merge, CRDT.
7. **PO approval required?** **Yes** for user-visible conflict policy.

---

## Cross-cutting engineering recommendations

### E-01 Tenant isolation (non-negotiable)
- Every tenant-owned table gets tenant ownership path; RLS on real PostgreSQL; server-side membership check before query.
- Storage objects private by default; signed/server-mediated access.
- Background jobs carry tenant context and idempotency keys.
- Tests: cross-tenant read/write/export/storage negative tests per resource family (09-TEST_STRATEGY.md).

### E-02 ID/traceability (F-01)
- Use canonical `PRD-*` IDs in new artifacts; add mapping table.

### E-03 F-29 technology baseline blocker
- 03-ARCHITECTURE.md §3 references Next.js/Supabase/PostgreSQL as prior context but no repo exists. **Before Phase 1 starts**, confirm stack/runtime/hosting target and create repo baseline. This is a dependency blocker, not a product feature.

### E-04 API conventions (supports D-22)
- Standard error shape (06-API_CONTRACT.md §4), correlation/request IDs, idempotency keys for retryable mutations, version tokens/If-Match for concurrency.
- No tenant existence leakage in errors.

### E-05 Data integrity (supports D-20/D-09)
- Same-customer project-site constraint enforced in DB (composite FK/trigger as engineering choice).
- Archive over delete for audit-relevant entities.

### E-06 Offline (supports D-18/D-27)
- Outbox schema: operationId UUID, tenantId, userId, entityType, entityId, opType, baseVersion, payload, status, createdAt, retryCount, lastError.
- Server dedup table keyed by (tenant_id, operation_id).

All engineering recommendations are subject to PO-approved product decisions and must be rechecked against the approved stack.
