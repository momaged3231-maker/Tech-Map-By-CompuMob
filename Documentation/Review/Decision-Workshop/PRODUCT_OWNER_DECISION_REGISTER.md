# Product Owner Decision Register — Phase 0

**Product:** TechMap by Compu Mob
**Date:** 2026-12-21
**Status:** Consolidation record. This register records explicit Product Owner decisions/acknowledgements provided on 2026-12-21. It does not approve any other open item.

## Status legend

| Status | Meaning |
|---|---|
| **APPROVED** | Explicitly decided by Product Owner on the recorded date. |
| **ACKNOWLEDGED** | Product Owner explicitly acknowledged the boundary/position; not a technical implementation approval. |
| **ENGINEERING SPECIFIED** | Engineering specification drafted; requires Product Owner review before being treated as approved. |
| **OPEN / UNAPPROVED** | Not decided. |
| **DEFERRED** | Explicitly deferred by Product Owner (not approved for now). |

## Decision register

| ID | Topic | Status | Date | Decision (exact scope) | Conditions / open remainder |
|---|---|---|---|---|---|
| D-01 | Multi-tenant membership | APPROVED | 2026-12-21 | Pilot users belong to one Tenant as a business policy. Architecture must support future multi-tenant memberships. Use `tenant_memberships`. Use `UNIQUE(tenant_id, user_id)`. Do not impose a permanent global `UNIQUE(user_id)` constraint. | Pilot policy only; future multi-tenant UX/operations remain OPEN. Schema implementation must remain future-extensible. |
| D-02 | Authentication / MFA | APPROVED WITH CONDITION (session/recovery values APPROVED 2026-12-23, ADR-P0-010) | 2026-12-21 | MFA is mandatory from Pilot for Tenant Owner and Tenant Admin. Use a managed authentication provider such as Supabase Auth. Exact provider selection remains subject to F-29 stack compatibility confirmation. | Exact provider selection conditional on F-29. Session lifetime APPROVED at 8 hours and account recovery APPROVED as all methods with email first (phone once an SMS provider exists) on 2026-12-23, recorded as ADR-P0-010. Ordinary-user MFA policy remains OPEN (not mandated by this decision). |
| D-03 | RBAC | APPROVED for explicitly reviewed permissions only; customers and sites approved 2026-12-23 (ADR-P0-011), all other resources remain OPEN | 2026-12-21 | Six-role model approved: Viewer, Auditor, Technician, Engineer, IT Manager, Tenant Admin, Tenant Owner (plus separate Platform Operator boundary). Permissions as recorded in §D-03 detail below. | Any permission not explicitly listed is OPEN. No additional permissions may be inferred. |
| D-15a | Tenant provisioning & lifecycle (Pilot) | APPROVED as a Pilot business policy | 2026-12-21 | During Pilot, Compu Mob Platform Operators alone provision tenants. Platform Operator assigns the initial Tenant Owner. Platform Operator controls suspend/reactivate/deactivate. No customer self-service tenant creation in Pilot. No permanent tenant purge in Pilot. | Pilot business policy, not a permanent architectural constraint. Preserve future self-service extensibility without redesigning multi-tenancy or weakening isolation. D-15b deferred. |
| D-15b | Billing/subscriptions/quotas | DEFERRED | 2026-12-21 | Billing/subscriptions/quotas remain deferred. | No commercial billing model approved. |
| D-22 | API boundary | ACKNOWLEDGED | 2026-12-21 | Product Owner acknowledges that MVP makes no public API promise to customers. Internal transport and implementation details are engineering-owned. Preserve clear internal contracts and server-side validation. Future public API requires a separate decision. | Acknowledgement only; no public API approved. Internal implementation remains engineering-owned within constraints. |
| D-24 | Requirement IDs | APPROVED | 2026-12-21 | Adopt `PRD-<AREA>-<NNN>`. IDs remain stable when titles or document locations change. Maintain legacy-to-canonical mapping. | APPROVED. F-01 mapping application is a separate unresolved documentation issue; source baseline docs unchanged. |
| D-26 | Security audit events (principles + P6 disposition) | Principles APPROVED; P6 = ACCEPTED WITH REQUIRED CORRECTIONS (corrections applied in `93af939`) — accepted as constrained Foundation/Phase 1 security baseline | 2026-12-21 | Principles approved as before. P5 resolved: unauthenticated identifier mode = BOTH raw identifier and salted hash with safeguards (encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention/deletion policy before Production). P6 disposition: engineering spec accepted with required corrections; corrections applied in `93af939`. Not blanket approval of every optional feature or unresolved Production value. | Open/conditional: failed-login aggregation numeric thresholds/windows and automatic lockout values; retention durations/legal hold/archive/purge schedules; raw-identifier retention/deletion policy before Production; encryption/key-management engineering specifics; notification channels/retry counts/SLAs/escalation windows; Emergency Access eligibility/approvers/duration/enablement (may remain disabled); audit export dataset boundaries/formats/confirmation/delivery workflow before enabling (permissions already approved); any future IP/UA collection (default NOT COLLECTED); hash chaining/signature option; support-access action-level granularity details before enabling. |

## P1-P6 canonical synchronization (2026-12-21)

| ID | Decision | Status | Notes |
|---|---|---|---|
| P1 | Tech Stack | PROVISIONALLY APPROVED (Pilot) | Recommended Pilot stack provisionally approved (Next.js + TypeScript + modular monolith + Supabase Postgres/Auth/Storage + PostgreSQL RLS + PWA/IndexedDB durable outbox + Vercel/Supabase for Pilot + Vitest/Playwright/GitHub Actions) as recommended in `TECH_STACK_RECOMMENDATION.md`. Not final Production hosting approval. Mandatory MFA for Tenant Owner/Admin still requires configuration and test evidence (provider capability is not proof). |
| P2 | Tenant Admin role assignment | RESOLVED | Tenant Admin may assign/revoke IT Manager, Engineer, Technician, Viewer, and Auditor only. Cannot assign/revoke Tenant Admin or Tenant Owner and cannot self-promote. Tenant Owner controls Tenant Admin assignments. |
| P3 | IT Manager membership management | RESOLVED | IT Manager cannot invite/revoke memberships or assign/change roles. |
| P4 | Sole Owner Recovery | RESOLVED (controlled process) | Approved controlled Platform Operator recovery process: (1) formal request from an organization representative; (2) verify organization identity and requester authority; (3) documented internal review/approval; (4) assign replacement Tenant Owner; (5) full audit trail and notifications to relevant parties. No automatic ownership change merely because support was contacted. Engineering workflow details must be defined before enabling the feature. |
| P5 | D26-A1 unauthenticated identifier | RESOLVED | BOTH raw identifier and salted hash, with approved safeguards (encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention and deletion policy before Production). |
| P6 | D-26 engineering specification disposition | ACCEPTED WITH REQUIRED CORRECTIONS | Corrections applied in `93af939`. Accepted as constrained Foundation/Phase 1 security baseline. Not blanket approval of every optional feature or unresolved Production value. D26-A3/D26-A4 remain conditional (use existing canonical IDs; do not rename). |

## Multi-App Architecture Approval (2026-12-22)

| ID | Decision | Status | Notes |
|---|---|---|---|
| ARCH-2026-12-22 | Multi-App Architecture | **APPROVED (Product Owner, 2026-12-22)** | Multi-app monorepo; independent NestJS API (Strict Clean Architecture, REST+OpenAPI internal contract); Next.js web consumes API only (no direct DB, no service-role in web); shared PostgreSQL/Supabase + RLS; API owns business authorization/tenant context/audit/storage authorization. Explicitly approves deviation from P1 Next.js-integrated backend. Supporting record: Documentation/Review/Phase-1-Foundation/MULTI_APP_ARCHITECTURE_DECISION_PROPOSAL.md. Gates: (1) Supabase Auth + BFF session lifecycle proof; (2) PostgreSQL role/RLS isolation + bypass-resistance proof; (3) Worker deferred until real approved use case. Deferred: Worker executable, Collector, offline/PWA sync, Work Orders, Monitoring/Discovery, public API, production deployment/final hosting. Supabase Auth remains subject to implementation-time confirmation; Vercel/Supabase remains provisional Pilot direction. |

## D-03 approved permission detail (recorded as approved)

**Customers and sites (approved 2026-12-23, ADR-P0-011).** Tenant Owner and Tenant Admin: full. IT Manager and Engineer: create and edit. Technician, Viewer and Auditor: read only. No role may delete. Every other resource remains OPEN.


### Role boundaries
- Viewer and Auditor are separate roles.
- Platform Operator is separate from tenant roles. Exceptional support access must be limited, authorized, and audited.

### Viewer
- Read-only ordinary operational records and reports.

### Auditor
- Read-only, including permitted audit-log access and audit-evidence export; no modifications or deletion.

### Technician
- Authorized field updates and assigned work orders; no administration, archive/delete, or organization-wide export.

### Engineer
- Technical records, interfaces, networks, IPs, connections, drawings linked to canonical records, Documented/Observed updates, technician-entry review/correction with audit history, and technical work orders.
- No user/role administration, tenant lifecycle/settings, permanent deletion, or organization-wide export.

### IT Manager
- Full operational management of tenant technology environment, including customers/projects/sites/location hierarchy/assets/interfaces/networks/connections/drawings/reports/work orders and review of technical staff; may archive/restore under policy.
- No tenant lifecycle, Platform Operator management, cross-tenant access, Tenant Owner authority changes, or audit-log modification/deletion.

### Tenant Admin
- Manage memberships and permitted roles, tenant settings and allowed offline/sharing settings, tenant data/reports, permitted security/administrative audit logs, archive/restore under policy.
- Cannot create/delete tenants, promote self to Owner, manage Platform Operators, cross tenant boundaries, modify/delete audit logs, or bypass mandatory MFA.

### Tenant Owner
- All Tenant Admin permissions; appoint/revoke Tenant Admin; manage memberships/roles; view tenant data/reports/audit logs; request tenant-wide export under policy; manage tenant settings/offline policies; transfer ownership to another eligible user through explicit confirmation and immutable audit recording.

### Cross-cutting rules (approved)
- Permanent deletion/purge of assets and records is unavailable in Pilot; archive instead.
- Restore is allowed to Tenant Owner, Tenant Admin, and IT Manager.
- Full-tenant export is Tenant Owner only, explicitly confirmed and audited.
- No tenant role may modify/delete audit logs.
- Sensitive membership/role/ownership/lifecycle changes must be audited.
- Mandatory MFA cannot be bypassed.
- Platform Operator is separate from tenant roles. Exceptional support access must be limited, authorized, and audited.

### D-03 resolved clarifications (P2/P3/P4, 2026-12-21)
- **P2 RESOLVED:** Tenant Admin may assign/revoke IT Manager, Engineer, Technician, Viewer, and Auditor only. Tenant Admin cannot assign/revoke Tenant Admin or Tenant Owner and cannot self-promote. Tenant Owner controls Tenant Admin assignments.
- **P3 RESOLVED:** IT Manager cannot invite/revoke memberships or assign/change roles.
- **P4 RESOLVED (Sole Owner Recovery):** approved controlled Platform Operator recovery process: (1) formal request from an organization representative; (2) verify organization identity and requester authority; (3) documented internal review/approval; (4) assign replacement Tenant Owner; (5) full audit trail and notifications to relevant parties. No automatic ownership change merely because support was contacted. Engineering workflow details must be defined before enabling the feature.

### D-03 open permission clarifications (not inferred)
- Exact "permitted" security/administrative audit-log subset for Tenant Admin (beyond "permitted security/administrative audit logs").
- Exact "allowed offline/sharing settings" scope.
- Exact archive scope by entity type and whether restore applies to all archived entities or a subset.
- Exact "ordinary operational records" boundary for Viewer (entity list).
- Whether Auditor has access to all tenant business records or audit-focused records plus supporting evidence.
- Exact export formats and "full-tenant export" dataset definition (content scope) — D-13 remains OPEN.
- Exact normal ownership-transfer eligibility rules and confirmation mechanism (ownership transfer permission remains approved; mechanics unresolved).
- Sole Owner Recovery engineering workflow details before enabling (request channel, evidence checklist, approver roles, SLA, notification templates, audit event payloads).

## Non-approved / still-open decisions

D-04–D-14 (except D-15a approved, D-15b deferred), D-16–D-21, D-23, D-25, D-27, D-28 remain OPEN/UNAPPROVED unless explicitly listed above. D-26 engineering specification remains pending review.
