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
| D-02 | Authentication / MFA | APPROVED WITH CONDITION | 2026-12-21 | MFA is mandatory from Pilot for Tenant Owner and Tenant Admin. Use a managed authentication provider such as Supabase Auth. Exact provider selection remains subject to F-29 stack compatibility confirmation. | Exact provider selection conditional on F-29. Unspecified session/recovery numeric policies remain OPEN for engineering specification. Ordinary-user MFA policy remains OPEN (not mandated by this decision). |
| D-03 | RBAC | APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN | 2026-12-21 | Six-role model approved: Viewer, Auditor, Technician, Engineer, IT Manager, Tenant Admin, Tenant Owner (plus separate Platform Operator boundary). Permissions as recorded in §D-03 detail below. | Any permission not explicitly listed is OPEN. No additional permissions may be inferred. |
| D-15a | Tenant provisioning & lifecycle (Pilot) | APPROVED as a Pilot business policy | 2026-12-21 | During Pilot, Compu Mob Platform Operators alone provision tenants. Platform Operator assigns the initial Tenant Owner. Platform Operator controls suspend/reactivate/deactivate. No customer self-service tenant creation in Pilot. No permanent tenant purge in Pilot. | Pilot business policy, not a permanent architectural constraint. Preserve future self-service extensibility without redesigning multi-tenancy or weakening isolation. D-15b deferred. |
| D-15b | Billing/subscriptions/quotas | DEFERRED | 2026-12-21 | Billing/subscriptions/quotas remain deferred. | No commercial billing model approved. |
| D-22 | API boundary | ACKNOWLEDGED | 2026-12-21 | Product Owner acknowledges that MVP makes no public API promise to customers. Internal transport and implementation details are engineering-owned. Preserve clear internal contracts and server-side validation. Future public API requires a separate decision. | Acknowledgement only; no public API approved. Internal implementation remains engineering-owned within constraints. |
| D-24 | Requirement IDs | APPROVED | 2026-12-21 | Adopt `PRD-<AREA>-<NNN>`. IDs remain stable when titles or document locations change. Maintain legacy-to-canonical mapping. | APPROVED. F-01 mapping application is a separate unresolved documentation issue; source baseline docs unchanged. |
| D-26 | Security audit events (principles) | Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW | 2026-12-21 | Principles approved: each failed login attempt is a separate event, with windowed aggregation for attack detection; never log passwords/tokens/secrets; mandatory event catalog approved (login success/failure, logout, MFA enrollment/challenge/failure, password reset/recovery, session revocation, membership invitation/change/revocation, role assignment/change, ownership transfer, tenant suspend/reactivate/deactivate, Platform Operator support access); Platform Operators have no automatic standing access to tenant data; ordinary support access requires explicit Tenant Owner or Tenant Admin approval, purpose, scope, time limit, and audit logging; emergency access is separate path only for critical security incidents with documented justification, customer notification, and mandatory post-incident review; audit events are append-only and cannot be modified/deleted by tenant roles; exact retention periods and legal archival/purge processes remain open until specified before Production; Tenant Owner and Tenant Admin must be notified of ordinary/emergency support access, ownership transfers, sensitive role/permission changes, and tenant lifecycle changes; notifications do not replace audit events. | Engineering spec drafted in `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md`; spec must be reviewed separately. D-26 is not fully approved. Unspecified numeric values remain OPEN. |

## D-03 approved permission detail (recorded as approved)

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

### D-03 open permission clarifications (not inferred)
- Exact "permitted" security/administrative audit-log subset for Tenant Admin (beyond "permitted security/administrative audit logs").
- Exact "allowed offline/sharing settings" scope.
- Exact archive scope by entity type and whether restore applies to all archived entities or a subset.
- Exact "ordinary operational records" boundary for Viewer (entity list).
- Whether Auditor has access to all tenant business records or audit-focused records plus supporting evidence.
- Exact export formats and "full-tenant export" dataset definition (content scope) — D-13 remains OPEN.
- Whether IT Manager can manage memberships or only operational records (membership management not explicitly granted; treated as OPEN/not granted).
- Exact ownership-transfer eligibility rules and confirmation mechanism.
- Break-glass/sole-owner recovery process.

## Non-approved / still-open decisions

D-04–D-14 (except D-15a approved, D-15b deferred), D-16–D-21, D-23, D-25, D-27, D-28 remain OPEN/UNAPPROVED unless explicitly listed above. D-26 engineering specification remains pending review.
