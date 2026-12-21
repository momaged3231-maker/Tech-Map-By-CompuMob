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

## ADR-P0-007 — D-26 Security Audit Events (Principles)

- **Status:** Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW (2026-12-21)
- **Decision:** Approved principles: each failed login attempt is a separate event, with windowed aggregation for attack detection; never log passwords/tokens/secrets; mandatory event catalog approved; Platform Operators have no automatic standing access to tenant data; ordinary support access requires explicit Tenant Owner or Tenant Admin approval, purpose, scope, time limit, and audit logging; emergency access is separate path only for critical security incidents with documented justification, customer notification, and mandatory post-incident review; audit events are append-only and cannot be modified/deleted by tenant roles; exact retention periods and legal archival/purge processes remain open until specified before Production; Tenant Owner and Tenant Admin must be notified of ordinary/emergency support access, ownership transfers, sensitive role/permission changes, and tenant lifecycle changes; notifications do not replace audit events.
- **Consequences:** D-26 is not fully approved. Engineering spec in `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md` is PENDING PRODUCT OWNER REVIEW. No numeric thresholds/retention windows are approved.
- **Open remainder:** Retention/legal archival/purge, aggregation windows/thresholds, notification delivery mechanics, emergency access workflow details, support-access event granularity details.
