# ADR — Phase 0 Approved Decisions (Consolidation)

**Status:** Accepted (for the specific decisions listed below only)
**Date:** 2026-12-21
**Deciders:** Product Owner (explicit decisions), recorded by Engineering Lead / Product Architect
**Scope:** Phase 0 decision consolidation. Does not close Phase 0 by itself.

## ADR-P0-001 — D-01 Multi-Tenant Membership (Pilot policy)

- **Status:** APPROVED (2026-12-21)
- **Decision:** Pilot users belong to one Tenant as a business policy. Architecture must support future multi-tenant memberships. Use `tenant_memberships`. Use `UNIQUE(tenant_id, user_id)`. Do not impose a permanent global `UNIQUE(user_id)` constraint.
- **Consequences:** Membership is modeled through `tenant_memberships` now; Pilot one-tenant-per-user is a policy/application rule that must be reversible without destructive schema redesign. Tenant isolation remains enforced by tenant-scoped data and server-side membership validation.
- **Open remainder:** Future multi-tenant UX, tenant switching, and membership lifecycle operations.

## ADR-P0-002 — D-02 Authentication / MFA

- **Status:** APPROVED WITH CONDITION (2026-12-21); exact provider confirmation remains subject to F-29.
- **Decision:** MFA is mandatory from Pilot for Tenant Owner and Tenant Admin. Use a managed authentication provider such as Supabase Auth. Exact provider selection remains subject to F-29 stack compatibility confirmation. Unspecified session/recovery numeric policies remain open for engineering specification.
- **Consequences:** Pilot auth design must not allow Tenant Owner/Admin without MFA. Provider selection is directionally approved but final choice is blocked on F-29 stack compatibility confirmation.
- **Open remainder:** Exact provider confirmation after F-29; session timeout/refresh/recovery numeric values; ordinary-user MFA policy.

## ADR-P0-003 — D-03 RBAC

- **Status:** APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN (2026-12-21)
- **Decision:** Six tenant roles approved (Viewer, Auditor, Technician, Engineer, IT Manager, Tenant Admin, Tenant Owner) with explicit boundaries recorded in `PRODUCT_OWNER_DECISION_REGISTER.md`. Platform Operator is separate from tenant roles. No tenant role may modify/delete audit logs. Mandatory MFA cannot be bypassed. Permanent deletion/purge unavailable in Pilot; archive instead. Restore allowed to Tenant Owner, Tenant Admin, and IT Manager. Full-tenant export is Tenant Owner only, explicitly confirmed and audited. Exceptional support access must be limited, authorized, and audited.
- **Consequences:** Permission implementation must deny by default and grant only explicitly approved capabilities. Unlisted permissions are OPEN and must not be inferred.
- **Open remainder:** Permission clarifications listed in `PRODUCT_OWNER_DECISION_REGISTER.md` (audit subset, offline/sharing scope, archive scope, export dataset, ownership transfer eligibility/confirmation, sole-owner recovery).

## ADR-P0-004 — D-15a Tenant Provisioning & Lifecycle (Pilot)

- **Status:** APPROVED as a Pilot business policy (2026-12-21)
- **Decision:** During Pilot, Compu Mob Platform Operators alone provision tenants. Platform Operator assigns the initial Tenant Owner. Platform Operator controls suspend/reactivate/deactivate. No customer self-service tenant creation in Pilot. No permanent tenant purge in Pilot. Billing/subscriptions/quotas (D-15b) remain deferred.
- **Consequences:** Tenant lifecycle controls are platform-operator-only in Pilot. This is not a permanent architectural constraint; future self-service must be possible without redesigning multi-tenancy or weakening isolation.
- **Open remainder:** D-15b deferred; D-28 onboarding flow details; self-service future design.

## ADR-P0-005 — D-24 Requirement IDs

- **Status:** APPROVED (2026-12-21). F-01 mapping application is a separate unresolved documentation issue.
- **Decision:** Adopt `PRD-<AREA>-<NNN>`. IDs remain stable when titles or document locations change. Maintain legacy-to-canonical mapping.
- **Consequences:** New review artifacts use canonical IDs; mapping table maintained in `D24_REQUIREMENT_ID_MAPPING.md`. Original 16 source docs remain unchanged.
- **Open remainder:** F-01 remains unresolved until mapping is applied through approved change control to source docs.

## ADR-P0-006 — D-22 API Boundary

- **Status:** ACKNOWLEDGED (2026-12-21)
- **Decision:** Product Owner acknowledges that MVP makes no public API promise to customers. Internal transport and implementation details are engineering-owned. Preserve clear internal contracts and server-side validation. Future public API requires a separate decision.
- **Consequences:** No public API commitment or versioning SLA in MVP. Internal API/transport choices remain engineering-owned within security/contract constraints.
- **Open remainder:** Future public API decision.

## ADR-P0-007 — D-26 Security Audit Events (Principles + P6 Disposition)

- **Status:** Principles APPROVED; P6 ACCEPTED WITH REQUIRED CORRECTIONS (corrections applied in `93af939`) — accepted as constrained Foundation/Phase 1 security baseline (2026-12-21).
- **Decision:** Approved principles as before. P5 resolved: unauthenticated identifier mode = BOTH raw identifier and salted hash with safeguards (encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention/deletion policy before Production). P6 disposition accepted with required corrections; corrections applied in `93af939`. Not blanket approval of every optional feature or unresolved Production value.
- **Consequences:** Accepted as constrained Foundation/Phase 1 security baseline; remaining open/conditional items are not approved by implication.
- **Open remainder:** Failed-login aggregation numeric thresholds/windows and automatic lockout values; retention durations/legal hold/archive/purge schedules; raw-identifier retention/deletion policy before Production; encryption/key-management engineering specifics; notification channels/retry counts/SLAs/escalation windows; Emergency Access eligibility/approvers/duration/enablement (may remain disabled); audit export dataset boundaries/formats/confirmation/delivery workflow before enabling (permissions already approved); any future IP/UA collection (default NOT COLLECTED); hash chaining/signature option; support-access action-level granularity details before enabling.

## ADR-P0-008 — P1-P4 Canonical Decisions (2026-12-21)

- **P1 — Tech Stack:** PROVISIONALLY APPROVED (Pilot). Recommended Pilot stack provisionally approved as in `TECH_STACK_RECOMMENDATION.md`. Not final Production hosting approval. Mandatory MFA for Tenant Owner/Admin still requires configuration and test evidence.
- **P2 — Tenant Admin role assignment:** RESOLVED. Tenant Admin may assign/revoke IT Manager, Engineer, Technician, Viewer, and Auditor only. Cannot assign/revoke Tenant Admin or Tenant Owner and cannot self-promote. Tenant Owner controls Tenant Admin assignments.
- **P3 — IT Manager membership management:** RESOLVED. IT Manager cannot invite/revoke memberships or assign/change roles.
- **P4 — Sole Owner Recovery:** RESOLVED (controlled Platform Operator process). (1) Formal request from an organization representative; (2) verify organization identity and requester authority; (3) documented internal review/approval; (4) assign replacement Tenant Owner; (5) full audit trail and notifications to relevant parties. No automatic ownership change merely because support was contacted. Engineering workflow details must be defined before enabling the feature.


## ADR-P0-009 — Multi-App Architecture (Approved 2026-12-22)

- **Status:** APPROVED by Product Owner (2026-12-22). Supporting record: Documentation/Review/Phase-1-Foundation/MULTI_APP_ARCHITECTURE_DECISION_PROPOSAL.md.
- **Decision:** Multi-app monorepo: `apps/web` (Next.js + TypeScript), `apps/api` (independent NestJS + TypeScript modular monolith, Strict Clean Architecture, REST + OpenAPI internal contract), shared PostgreSQL/Supabase with RLS, API owns business authorization/tenant context/audit emission/storage authorization. This explicitly approves the deviation from P1's original Next.js-integrated backend (route handlers/server actions); P1 remains provisionally approved for the Pilot stack elements that remain consistent (Next.js frontend, Supabase Postgres/Auth/Storage, RLS + server authorization, PWA/IndexedDB planned, Vitest/Playwright/Postgres integration/GitHub Actions, Vercel/Supabase provisional Pilot direction — not final Production hosting approval).
- **Mandatory implementation gates:** (1) Prove Supabase Auth + BFF session lifecycle compatibility with tests (provider capability is not proof; `aal2` required for Tenant Owner/Admin). (2) Prove PostgreSQL role/RLS isolation and bypass resistance with real tests (set_config('request.jwt.claims', ..., true) + SET LOCAL ROLE authenticated, NOBYPASSRLS login role, pool-isolation tests). (3) Keep Worker deferred until a real approved use case exists (Worker = future boundary; no executable/stub in Batch 1).
- **Deferred:** Worker executable, Windows Collector, offline/PWA sync, Work Orders, Monitoring/Discovery, public customer API, production deployment/final hosting selection.

## ADR-P0-010 — D-02 Session Lifetime and Account Recovery (Resolved 2026-12-23)

- **Status:** APPROVED (2026-12-23) for the two values below only.
- **Decision:** Session lifetime is **8 hours**. Account recovery is supported by **all available methods, with email first**; recovery by phone is added once an SMS provider is in place.
- **Consequences:** The Batch 2 BFF design (`BATCH2_SUPABASE_AUTH_BFF_PREPARATION.md` §3.2) no longer has an unresolved cookie/session lifetime for the access-session boundary: the approved session lifetime is 8 hours, and the refresh cookie policy follows it. Recovery flows must offer email first and must not require a phone number to exist.
- **Open remainder:** Ordinary-user MFA policy (unchanged from ADR-P0-002). Refresh-token rotation window and idle timeout are not set by this decision and are not invented here; only the 8-hour session lifetime and the recovery method order are approved.

## ADR-P0-011 — Customer and Site Permissions (Resolved 2026-12-23)

- **Status:** APPROVED (2026-12-23) for customers and sites only.
- **Decision:** Tenant Owner and Tenant Admin may do everything on customers and sites. IT Manager and Engineer may create and edit both. Technician, Viewer and Auditor are read-only on both.
- **Scope:** This resolves the D-03 remainder for these two resources and nothing else. Permissions for projects, locations, assets, networks, drawings, work orders and exports remain OPEN and must not be inferred from this table. (Projects and locations were added later by ADR-P0-012, as a recorded decision rather than an inference.)
- **Consequences:** The API enforces these rules server-side from a single matrix module; the client never decides. Every customer and site mutation writes an audit event in the same transaction as the change, so a failed audit fails the mutation (D-26). There is no DELETE permission for any role: records are archived, never purged (D-15a).
- **Open remainder:** permission rows for every other resource; archive and restore mechanics (D-09).

## ADR-P0-012 — Project and Location Permissions (Taken 2026-12-23, pending product-owner review)

- **Status:** TAKEN by the build for Phase 2 slice A, pending Product Owner confirmation. Revisitable.
- **Decision:** Projects and locations take exactly the ADR-P0-011 rows: Tenant Owner and Tenant Admin do everything, IT Manager and Engineer create and update, Technician, Viewer and Auditor read, and no role deletes.
- **Why it was taken rather than left open:** the slice ships endpoints for both resources, and leaving them unlisted would have meant either open endpoints or a broken screen. ADR-P0-011 forbids inferring, so this is recorded as its own decision.
- **Alternatives rejected:** a narrower rule for either resource (nothing in the documentation distinguishes them from customers and sites); leaving both resources out of the matrix (would ship open or unusable endpoints).
- **Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_A_STRUCTURE.md` (ADR-P2-003).
- **Open remainder:** permission rows for assets, interfaces, IP addresses, networks, drawings, work orders and exports, plus archive and restore mechanics (D-09).

## ADR-P0-013 — Asset, Interface and Address Permissions (Taken 2026-12-23, pending product-owner review)

- **Status:** TAKEN by the build for Phase 2 slice B, pending Product Owner confirmation. Revisitable.
- **Decision:** assets, interfaces and addresses take the ADR-P0-011 rows unchanged: Tenant Owner and Tenant Admin do everything, IT Manager and Engineer create and update, Technician, Viewer and Auditor read, and no role deletes. Manufacturers and device models follow the asset rows.
- **Why it was taken rather than left open:** the slice ships endpoints for all three, and ADR-P0-011 forbids inferring.
- **Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_B_INVENTORY.md` (ADR-P2-008).
- **Open remainder:** networks, VLANs, connections, drawings, work orders, exports, archive and restore (D-09).

## ADR-P0-014 — Document and Diagram Permissions (Taken 2026-12-23, pending product-owner review)

- **Status:** TAKEN by the build for Phase 2 slice C, pending Product Owner confirmation. Revisitable.
- **Decision:** documents and diagrams take the ADR-P0-011 rows unchanged: Tenant Owner and Tenant Admin do everything, IT Manager and Engineer create and update, Technician, Viewer and Auditor read, and no role deletes.
- **Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_C_DOCUMENTS_TOPOLOGY.md` (ADR-P2-012).
- **Open remainder:** networks, VLANs, connections, work orders, maintenance, exports, archive and restore (D-09).

## ADR-P0-015 — Network, VLAN and Connection Permissions (Taken 2026-12-23, pending product-owner review)

- **Status:** TAKEN by the build for Phase 2 slice D, pending Product Owner confirmation. Revisitable.
- **Decision:** networks, VLANs and connections take the ADR-P0-011 rows unchanged; segments and segment membership follow the network rows.
- **Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_D_NETWORK.md` (ADR-P2-016).
- **Open remainder:** work orders, maintenance, exports, archive and restore (D-09), membership administration (PRD-RBAC-003).

## ADR-P0-016 — Membership Administration Permissions (Taken 2026-12-23, pending product-owner review)

- **Status:** TAKEN by the build for Phase 2 slice E, pending Product Owner confirmation. Revisitable.
- **Decision:** membership administration is limited to Tenant Owner and Tenant Admin, for read as well as write. Every other role is denied, including IT Manager.
- **Record:** `Documentation/Review/Phase-2-Domain/ADR_SLICE_E_MEMBERSHIP_ARCHIVE.md` (ADR-P2-021).
